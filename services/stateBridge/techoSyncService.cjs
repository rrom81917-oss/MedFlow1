'use strict';
const crypto = require('crypto');
const { pool } = require('../../lib/db.cjs');
const { enqueue } = require('../../lib/queue.cjs');
const { BridgeError, request } = require('../../lib/http.cjs');

const MOCK = () => process.env.USE_MOCK_SDC === 'true';

/* â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ identifier â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */
function parseIdentifier(input) {
  const d = String(input || '').replace(/\D/g, '');
  if (d.length === 14) return { type: 'ABHA', value: d };
  if (d.length === 10) return { type: 'MOBILE', value: d };
  if (d.length === 12 && d.startsWith('91')) return { type: 'MOBILE', value: d.slice(2) };
  throw new BridgeError(400, 'BAD_IDENTIFIER', 'Provide a 14-digit ABHA number or 10-digit mobile number');
}

/* â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ alert derivation (shared by mock + real) â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */
function hbCategory(hb) {   // MoHFW pregnancy anaemia bands
  if (hb == null) return null;
  if (hb >= 11) return 'NORMAL';
  if (hb >= 10) return 'MILD';
  if (hb >= 7) return 'MODERATE';
  return 'SEVERE';
}

function deriveAlerts(p) {
  const alerts = [];
  const m = p.maternal;
  if (m?.isPregnant) {
    if (m.hrp?.flag) alerts.push({ severity: 'HIGH', code: 'HRP', message: `High-risk pregnancy: ${(m.hrp.reasons || []).join('; ') || 'flagged by ASHA/ANM'}` });
    if (m.hb?.category === 'SEVERE') alerts.push({ severity: 'HIGH', code: 'HB_SEVERE', message: `Severe anaemia (Hb ${m.hb.latest} g/dL)` });
    else if (m.hb?.category === 'MODERATE') alerts.push({ severity: 'MEDIUM', code: 'HB_MODERATE', message: `Moderate anaemia (Hb ${m.hb.latest} g/dL)` });
    if (m.hb?.direction === 'FALLING') alerts.push({ severity: 'MEDIUM', code: 'HB_FALLING', message: 'Hb trend falling across ANC visits' });
    if (m.anc?.overdue) alerts.push({ severity: 'MEDIUM', code: 'ANC_OVERDUE', message: `ANC overdue (due ${m.anc.nextDueDate})` });
  }
  const imm = p.child?.immunization;
  if (imm?.overdue?.length) alerts.push({ severity: 'MEDIUM', code: 'IMM_OVERDUE', message: `Overdue vaccines: ${imm.overdue.join(', ')}` });
  else if (imm?.due?.length) alerts.push({ severity: 'INFO', code: 'IMM_DUE', message: `Vaccines due: ${imm.due.join(', ')}` });
  const n = p.ncd;
  if (n?.hypertension?.status === 'UNCONTROLLED') alerts.push({ severity: 'MEDIUM', code: 'HTN_UNCONTROLLED', message: `Hypertension uncontrolled (last BP ${n.hypertension.lastBp})` });
  if (n?.diabetes?.status === 'UNCONTROLLED') alerts.push({ severity: 'MEDIUM', code: 'DM_UNCONTROLLED', message: `Diabetes uncontrolled (last RBS ${n.diabetes.lastRbs} mg/dL)` });
  return alerts;
}

/* â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ mock (deterministic per identifier) â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */
function hashSeed(s) { let h = 2166136261; for (const ch of s) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
const dayShift = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);

function mockProfile(id) {
  const seed = hashSeed(`${id.type}:${id.value}`);
  const scenario = seed % 4;
  const base = {
    source: 'MOCK', stale: false, fetchedAt: new Date().toISOString(), identifier: id,
    member: { name: null, techoMemberId: `TCH-${String(seed).slice(0, 8)}`, ashaName: 'Meena Ben Parmar', ashaMobile: '9876500000', village: 'Dhunsol', subCenter: 'Dhunsol SC', gender: null, ageYears: null },
    maternal: null, child: null, ncd: null,
  };

  if (scenario === 0 || scenario === 3) {            // pregnant: high-risk / low-risk
    const hrp = scenario === 0;
    const hbs = hrp ? [10.4, 9.1, 7.2, 6.4] : [12.1, 11.6, 11.4];
    const last = hbs[hbs.length - 1];
    base.member.gender = 'female'; base.member.ageYears = hrp ? 19 : 26;
    base.maternal = {
      isPregnant: true, lmp: dayShift(-(hrp ? 218 : 130)), edd: dayShift(hrp ? 62 : 150),
      gestationWeeks: hrp ? 31 : 18, gravida: hrp ? 2 : 1, parity: hrp ? 1 : 0,
      hrp: hrp
        ? { flag: true, reasons: ['Severe anaemia (Hb < 7 g/dL)', 'Previous LSCS', 'Age < 20'], identifiedOn: dayShift(-40) }
        : { flag: false, reasons: [], identifiedOn: null },
      anc: { visitsCompleted: hrp ? 3 : 2, lastVisitDate: dayShift(hrp ? -38 : -21), nextDueDate: dayShift(hrp ? -6 : 9), overdue: hrp },
      hb: {
        latest: last, category: hbCategory(last),
        direction: hbs.length > 1 && last < hbs[hbs.length - 2] - 0.5 ? 'FALLING' : 'STABLE',
        trend: hbs.map((value, i) => ({ date: dayShift(-(hbs.length - i) * 30), value })),
      },
    };
  } else if (scenario === 1) {                       // infant: immunisation due
    base.member.gender = 'female'; base.member.ageYears = 0;
    base.child = {
      dob: dayShift(-190), ageMonths: 6,
      immunization: {
        completed: ['BCG', 'OPV-0', 'Hep-B birth', 'Pentavalent-1', 'Pentavalent-2', 'OPV-1', 'OPV-2', 'Rota-1', 'Rota-2', 'fIPV-1'],
        due: ['Pentavalent-3', 'OPV-3'], overdue: ['Pentavalent-3'],
      },
    };
  } else {                                           // adult NCD
    base.member.gender = 'male'; base.member.ageYears = 52;
    base.ncd = {
      hypertension: { status: 'UNCONTROLLED', lastBp: '158/98', lastScreenedOn: dayShift(-12) },
      diabetes: { status: 'CONTROLLED', lastRbs: 142, lastScreenedOn: dayShift(-40) },
      oralCancerScreening: { status: 'DUE' }, breastCancerScreening: { status: 'NOT_APPLICABLE' }, cervicalCancerScreening: { status: 'NOT_APPLICABLE' },
    };
  }
  base.alerts = deriveAlerts(base);
  return base;
}

/* â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ real API adapter â€” adjust to the actual TeCHO+ contract â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */
function normalizeTechoResponse(raw, id) {
  const r = raw?.data || raw || {};
  const mat = r.maternal || r.pregnancy || null;
  const hbTrend = (mat?.hb?.trend || mat?.hbTrend || []).map((x) => ({ date: x.date, value: Number(x.value ?? x.hb) }));
  const latest = mat?.hb?.latest ?? (hbTrend.length ? hbTrend[hbTrend.length - 1].value : null);
  const out = {
    source: 'TECHO', stale: false, fetchedAt: new Date().toISOString(), identifier: id,
    member: {
      name: r.member?.name || r.name || null, techoMemberId: r.member?.techoMemberId || r.memberId || null,
      ashaName: r.member?.ashaName || r.ashaName || null, ashaMobile: r.member?.ashaMobile || null,
      village: r.member?.village || null, subCenter: r.member?.subCenter || null,
      gender: r.member?.gender || null, ageYears: r.member?.ageYears ?? null,
    },
    maternal: mat ? {
      isPregnant: !!(mat.isPregnant ?? true), lmp: mat.lmp || null, edd: mat.edd || null,
      gestationWeeks: mat.gestationWeeks ?? null, gravida: mat.gravida ?? null, parity: mat.parity ?? null,
      hrp: { flag: !!(mat.hrp?.flag ?? mat.isHrp), reasons: mat.hrp?.reasons || mat.hrpReasons || [], identifiedOn: mat.hrp?.identifiedOn || null },
      anc: { visitsCompleted: mat.anc?.visitsCompleted ?? null, lastVisitDate: mat.anc?.lastVisitDate || null, nextDueDate: mat.anc?.nextDueDate || null, overdue: !!mat.anc?.overdue },
      hb: {
        latest, category: hbCategory(latest), trend: hbTrend,
        direction: hbTrend.length > 1 && hbTrend[hbTrend.length - 1].value < hbTrend[hbTrend.length - 2].value - 0.5 ? 'FALLING' : 'STABLE',
      },
    } : null,
    child: r.child || r.immunization ? { dob: r.child?.dob || null, ageMonths: r.child?.ageMonths ?? null, immunization: r.child?.immunization || r.immunization } : null,
    ncd: r.ncd || null,
  };
  out.alerts = deriveAlerts(out);
  return out;
}

async function fetchReal(id) {
  if (!process.env.TECHO_BASE_URL) throw new BridgeError(500, 'TECHO_NOT_CONFIGURED', 'TECHO_BASE_URL not set');
  const qs = id.type === 'ABHA' ? `abha=${id.value}` : `mobile=${id.value}`;
  const raw = await request(`${process.env.TECHO_BASE_URL}${process.env.TECHO_ALERTS_PATH || '/members/alerts'}?${qs}`, {
    headers: { 'x-api-key': process.env.TECHO_API_KEY || '', Authorization: `Bearer ${process.env.TECHO_API_KEY || ''}` },
    timeoutMs: 8000,
  });
  return normalizeTechoResponse(raw, id);
}

/** Maternal (HRP/ANC/Hb), child immunisation and NCD flags. Falls back to cache when offline. */
async function fetchTechoMemberAlerts(abhaOrMobile, { facilityId } = {}) {
  const id = parseIdentifier(abhaOrMobile);
  if (MOCK()) return mockProfile(id);

  try {
    const data = await fetchReal(id);
    if (facilityId) {
      await pool.query(
        `INSERT INTO techo_alert_cache (facility_id, identifier, payload, fetched_at) VALUES ($1, $2, $3::jsonb, now())
         ON CONFLICT (facility_id, identifier) DO UPDATE SET payload = EXCLUDED.payload, fetched_at = now()`,
        [facilityId, id.value, JSON.stringify(data)]
      );
    }
    return data;
  } catch (e) {
    if (e.kind === 'network' && facilityId) {
      const c = (await pool.query('SELECT payload, fetched_at FROM techo_alert_cache WHERE facility_id = $1 AND identifier = $2', [facilityId, id.value])).rows[0];
      if (c) return { ...c.payload, stale: true, fetchedAt: c.fetched_at };
      throw new BridgeError(503, 'TECHO_OFFLINE', 'TeCHO+ unreachable and no cached data for this member');
    }
    if (e instanceof BridgeError) throw e;
    throw new BridgeError(502, 'TECHO_ERROR', e.message);
  }
}

/* â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ outcome â†’ queue â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */
const OUTCOMES = ['LIVE_BIRTH', 'STILLBIRTH', 'ABORTION_MTP'];

function validateClinicalEvent(ev) {
  if (!ev || typeof ev !== 'object') throw new BridgeError(400, 'BAD_EVENT', 'clinicalEvent required');
  const at = ev.occurredAt || new Date().toISOString();
  if (Number.isNaN(Date.parse(at))) throw new BridgeError(400, 'BAD_EVENT', 'occurredAt must be an ISO date');

  switch (ev.type) {
    case 'DIAGNOSIS': {
      const dx = (ev.diagnoses || []).map((x) => (typeof x === 'string' ? { text: x } : x)).filter((x) => x?.text);
      if (!dx.length) throw new BridgeError(400, 'BAD_EVENT', 'DIAGNOSIS needs at least one diagnosis');
      return { type: 'DIAGNOSIS', occurredAt: at, diagnoses: dx, hrpFlag: !!ev.hrpFlag, hrpReasons: ev.hrpReasons || [], trimester: ev.trimester || null, visitType: ev.visitType || 'OPD' };
    }
    case 'IV_IRON_SUCROSE': {
      const dose = Number(ev.doseMg);
      if (!(dose > 0 && dose <= 500)) throw new BridgeError(400, 'BAD_EVENT', 'doseMg must be between 1 and 500');
      return { type: 'IV_IRON_SUCROSE', occurredAt: at, doseMg: dose, batchNo: ev.batchNo || null, courseNo: ev.courseNo || null, hbBefore: ev.hbBefore ?? null, adverseReaction: ev.adverseReaction || null };
    }
    case 'DELIVERY_OUTCOME': {
      if (!OUTCOMES.includes(ev.outcome)) throw new BridgeError(400, 'BAD_EVENT', `outcome must be one of ${OUTCOMES.join(', ')}`);
      if (!ev.mode) throw new BridgeError(400, 'BAD_EVENT', 'mode of delivery required');
      return {
        type: 'DELIVERY_OUTCOME', occurredAt: at, outcome: ev.outcome, mode: ev.mode, place: ev.place || 'FACILITY',
        babySex: ev.babySex || null, birthWeightKg: ev.birthWeightKg ?? null, apgar1: ev.apgar1 ?? null, apgar5: ev.apgar5 ?? null,
        motherCondition: ev.motherCondition || null, babyCondition: ev.babyCondition || null, complications: ev.complications || null,
      };
    }
    default:
      throw new BridgeError(400, 'BAD_EVENT', 'type must be DIAGNOSIS | IV_IRON_SUCROSE | DELIVERY_OUTCOME');
  }
}

async function queueClinicalOutcomeForTecho(patientId, clinicalEvent, { facilityId } = {}) {
  const ev = validateClinicalEvent(clinicalEvent);
  const { rows } = await pool.query(
    `SELECT id, hospital_id, uhid, name, abha_number, techo_member_id, contact
       FROM patients WHERE id::text = $1 AND ($2::text IS NULL OR hospital_id::text = $2)`,
    [String(patientId), facilityId || null]
  );
  const pt = rows[0];
  if (!pt) throw new BridgeError(404, 'PATIENT_NOT_FOUND', 'Patient not found for this facility');
  if (!pt.techo_member_id && !pt.abha_number && !pt.contact) {
    throw new BridgeError(422, 'NO_MEMBER_REF', 'Patient has no TeCHO member id, ABHA number or mobile to match against');
  }

  const key = clinicalEvent.eventId
    || crypto.createHash('sha1').update(`${pt.id}|${ev.type}|${ev.occurredAt}|${ev.doseMg ?? ''}|${ev.outcome ?? ''}`).digest('hex');

  const q = await enqueue(pool, {
    facilityId: String(pt.hospital_id), targetSystem: 'TECHO', eventType: `OUTCOME_${ev.type}`,
    payload: {
      member: { techoMemberId: pt.techo_member_id, abhaNumber: pt.abha_number, mobile: pt.contact, uhid: pt.uhid, name: pt.name },
      event: ev,
      source: { facilityId: String(pt.hospital_id), recordedAt: new Date().toISOString() },
    },
    idempotencyKey: `techo:${key}`,
  });
  return { queueId: q.id, status: q.status, duplicate: q.duplicate };
}

module.exports = { fetchTechoMemberAlerts, queueClinicalOutcomeForTecho, deriveAlerts, hbCategory };