'use strict';
const crypto = require('crypto');
const { pool, withTransaction } = require('../../lib/db.cjs');
const { enqueue } = require('../../lib/queue.cjs');
const { BridgeError, request } = require('../../lib/http.cjs');
const { getAbdmToken } = require('../../lib/abdmAuth.cjs');

const UHID_PREFIX = process.env.UHID_PREFIX || 'CHCD';
const DEFAULT_DEPT = process.env.DEFAULT_OPD_DEPARTMENT || 'General Medicine';
const NEW_PATIENT_STATUS = process.env.ABHA_NEW_PATIENT_STATUS || 'Registered';

/* ───────────── ABHA helpers ───────────── */
const normalizeAbhaNumber = (v) => String(v || '').replace(/\D/g, '');
const isValidAbhaNumber = (v) => /^\d{14}$/.test(normalizeAbhaNumber(v));
const formatAbhaNumber = (v) => {
  const d = normalizeAbhaNumber(v);
  return [d.slice(0, 2), d.slice(2, 6), d.slice(6, 10), d.slice(10, 14)].filter(Boolean).join('-');
};
const mapGender = (g) => ({ M: 'male', F: 'female', O: 'other' }[String(g || '').toUpperCase()] || 'other');

function ageYearsFrom(p) {
  const y = Number(p.yearOfBirth);
  if (!y) return null;
  const m = Number(p.monthOfBirth) || 1;
  const d = Number(p.dayOfBirth) || 1;
  const dob = new Date(Date.UTC(y, m - 1, d));
  const now = new Date();
  let age = now.getUTCFullYear() - dob.getUTCFullYear();
  const diff = (now.getUTCMonth() - dob.getUTCMonth()) || (now.getUTCDate() - dob.getUTCDate());
  if (diff < 0) age -= 1;
  return Math.max(age, 0);
}

function dobIso(p) {
  if (!p.yearOfBirth) return null;
  let s = String(p.yearOfBirth);
  if (p.monthOfBirth) {
    s += `-${String(p.monthOfBirth).padStart(2, '0')}`;
    if (p.dayOfBirth) s += `-${String(p.dayOfBirth).padStart(2, '0')}`;
  }
  return s;
}

/* ───────────── UHID + OPD token (inside a transaction) ───────────── */
async function nextUhid(client, facilityId) {
  const prefix = `${UHID_PREFIX}/${new Date().getFullYear()}/`;
  await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`uhid:${facilityId}`]);
  const { rows } = await client.query(
    `SELECT uhid FROM patients WHERE hospital_id::text = $1 AND uhid LIKE $2 ORDER BY uhid DESC LIMIT 1`,
    [facilityId, `${prefix}%`]
  );
  let next = 3000;
  if (rows[0]) {
    const n = parseInt(String(rows[0].uhid).split('/').pop(), 10);
    if (!Number.isNaN(n)) next = n + 1;
  }
  return `${prefix}${String(next).padStart(6, '0')}`;
}

async function nextOpdToken(client, facilityId, patientId) {
  await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`token:${facilityId}`]);
  const today = `(now() AT TIME ZONE 'Asia/Kolkata')::date`;
  const existing = await client.query(
    `SELECT token_no, token_label FROM opd_queue_tokens
      WHERE facility_id = $1 AND patient_id = $2 AND token_date = ${today}`,
    [facilityId, patientId]
  );
  if (existing.rows[0]) return { tokenNo: existing.rows[0].token_no, tokenLabel: existing.rows[0].token_label };

  const { rows } = await client.query(
    `SELECT COALESCE(MAX(token_no), 0) + 1 AS n FROM opd_queue_tokens
      WHERE facility_id = $1 AND token_date = ${today}`,
    [facilityId]
  );
  const tokenNo = rows[0].n;
  const tokenLabel = `OPD-${String(tokenNo).padStart(3, '0')}`;
  await client.query(
    `INSERT INTO opd_queue_tokens (facility_id, patient_id, token_date, token_no, token_label)
     VALUES ($1, $2, ${today}, $3, $4)`,
    [facilityId, patientId, tokenNo, tokenLabel]
  );
  return { tokenNo, tokenLabel };
}

/* ───────────── ABDM M1 Scan & Share ───────────── */
function onShareBody(originalRequestId, { healthId, tokenLabel }, error) {
  return {
    requestId: crypto.randomUUID(),
    timestamp: new Date().toISOString(),
    acknowledgement: error ? null : { status: 'SUCCESS', healthId: healthId || null, tokenNumber: tokenLabel },
    error: error ? { code: error.code || 1000, message: String(error.message || 'Processing failed').slice(0, 200) } : null,
    resp: { requestId: originalRequestId },
  };
}

async function processProfileShare(body) {
  const { requestId, profile, location } = body;
  const p = profile.patient;
  const hipCode = profile.hipCode;

  const reg = (await pool.query('SELECT * FROM facility_registry WHERE hip_id = $1', [hipCode])).rows[0];
  if (!reg) throw new BridgeError(404, 'UNKNOWN_HIP', `No facility registered for hipCode ${hipCode}`);
  const facilityId = String(reg.facility_id);

  const abhaNumber = normalizeAbhaNumber(p.healthIdNumber) || null;
  if (abhaNumber && !isValidAbhaNumber(abhaNumber)) {
    throw new BridgeError(400, 'INVALID_ABHA', 'healthIdNumber must be 14 digits');
  }
  const abhaAddress = p.healthId || null;
  const mobile = (p.identifiers || []).find((i) => String(i.type).toUpperCase() === 'MOBILE')?.value || '';
  const a = p.address || {};
  const address = [a.line, a.district, a.state, a.pincode].filter(Boolean).join(', ');
  const ageYears = ageYearsFrom(p);
  const gender = mapGender(p.gender);
  const consentRef = JSON.stringify({
    type: 'PROFILE_SHARE', requestId, hipCode, sharedAt: new Date().toISOString(),
    intent: body.intent?.type || 'PROFILE_SHARE', location: location || null,
  });

  const result = await withTransaction(async (c) => {
    const dup = await c.query('SELECT * FROM abha_scan_inbox WHERE facility_id = $1 AND request_id = $2', [facilityId, requestId]);
    if (dup.rows[0]) {
      return { duplicate: true, patientId: dup.rows[0].patient_id, uhid: dup.rows[0].uhid, tokenNo: dup.rows[0].token_no, tokenLabel: dup.rows[0].token_label };
    }

    const found = await c.query(
      `SELECT id, uhid FROM patients
        WHERE hospital_id::text = $1
          AND (($2::text IS NOT NULL AND abha_number = $2::text)
            OR ($3::text IS NOT NULL AND lower(abha_address) = lower($3::text)))
        ORDER BY created_at DESC LIMIT 1`,
      [facilityId, abhaNumber, abhaAddress]
    );

    let patientId; let uhid; let isNew = false;
    if (found.rows[0]) {
      patientId = String(found.rows[0].id);
      uhid = found.rows[0].uhid;
      await c.query(
        `UPDATE patients
            SET abha_number  = COALESCE(abha_number, $2::text),
                abha_address = COALESCE($3::text, abha_address),
                consent_token = $4,
                contact = CASE WHEN COALESCE(contact, '') = '' THEN $5 ELSE contact END
          WHERE id::text = $1`,
        [patientId, abhaNumber, abhaAddress, consentRef, mobile]
      );
    } else {
      isNew = true;
      uhid = await nextUhid(c, facilityId);
      const ins = await c.query(
        `INSERT INTO patients
           (hospital_id, display_id, name, age, gender, uhid, triage, status, department, visit_type,
            occupation, address, insurance_id, contact, email, whatsapp_opt_in, assigned_doctor, vitals,
            abha_number, abha_address, consent_token)
         VALUES ($1, $2, $3, $4, $5, $6, to_jsonb('GREEN'::text), $7, $8, 'OPD',
                 '', $9, '', $10, '', true, '', NULL,
                 $11, $12, $13)
         RETURNING id`,
        [facilityId, `#${Math.floor(Math.random() * 9000 + 10)}`, p.name || 'Unknown', `${ageYears ?? 0}y`, gender, uhid,
         NEW_PATIENT_STATUS, DEFAULT_DEPT, address, mobile, abhaNumber, abhaAddress, consentRef]
      );
      patientId = String(ins.rows[0].id);
    }

    const { tokenNo, tokenLabel } = await nextOpdToken(c, facilityId, patientId);

    const summary = { name: p.name || '', gender, ageYears, dob: dobIso(p), address, contact: mobile, abhaNumber, abhaAddress };
    await c.query(
      `INSERT INTO abha_scan_inbox
         (facility_id, request_id, abha_number, abha_address, profile, patient_id, uhid, token_no, token_label, is_new_patient)
       VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7, $8, $9, $10)`,
      [facilityId, requestId, abhaNumber, abhaAddress, JSON.stringify(summary), patientId, uhid, tokenNo, tokenLabel, isNew]
    );

    // Offline-first: the gateway acknowledgement goes through the queue and is retried by the worker
    await enqueue(c, {
      facilityId, targetSystem: 'ABHA', eventType: 'PROFILE_ON_SHARE',
      payload: onShareBody(requestId, { healthId: abhaAddress, tokenLabel }, null),
      idempotencyKey: `on-share:${requestId}`,
    });
    return { duplicate: false, patientId, uhid, tokenNo, tokenLabel };
  });
  return result;
}



  /** POST /v1.0/patients/profile/share  (ABDM gateway callback) */
async function handleScanAndShareWebhook(req, res) {
  const body = req.body || {};
  
  console.log('[ABHA WEBHOOK HIT]', {
    path: req.originalUrl,
    requestId: body.requestId,
    hipCode: body.profile?.hipCode,
  });
  if (!body.requestId || !body.profile?.patient || !body.profile?.hipCode) {
    return res.status(400).json({ error: { code: 1000, message: 'requestId, profile.hipCode and profile.patient are required' } });
  }
  res.status(202).json({ status: 'ACCEPTED' }); // gateway expects a fast 202; result goes via on-share

  

  try {
    await processProfileShare(body);
  } catch (err) {
    console.error('[abha] profile share failed:', err.message);
    try {
      const reg = (await pool.query('SELECT facility_id FROM facility_registry WHERE hip_id = $1', [body.profile.hipCode])).rows[0];
      await enqueue(pool, {
        facilityId: String(reg?.facility_id || body.profile.hipCode),
        targetSystem: 'ABHA', eventType: 'PROFILE_ON_SHARE',
        payload: onShareBody(body.requestId, {}, { code: 1000, message: err.message }),
        idempotencyKey: `on-share-err:${body.requestId}`,
      });
    } catch (e2) {
      console.error('[abha] could not queue on-share error:', e2.message);
    }
  }
}



async function getFacilityQr(facilityId) {
  const fid = String(facilityId || 'CHC').trim() || 'CHC';

  let reg = (
    await pool.query(
      `SELECT * FROM facility_registry
        WHERE facility_id = $1 OR lower(facility_id) = lower($1)
        LIMIT 1`,
      [fid]
    )
  ).rows[0];

  if (!reg || !reg.hip_id) {
    reg = (
      await pool.query(
        `SELECT * FROM facility_registry
          WHERE facility_id = 'CHC' OR hip_id = 'IN3110000116_2'
          ORDER BY (hip_id IS NOT NULL) DESC
          LIMIT 1`
      )
    ).rows[0];
  }

  if (!reg || !reg.hip_id) {
    throw new BridgeError(
      404,
      'NO_HIP',
      `No HIP mapping found for facility_id: ${fid}`
    );
  }

  const qrPayload =
    (reg.qr_payload && String(reg.qr_payload).trim()) ||
    `https://phr.abdm.gov.in/phr/v3/share-profile?hip-id=${encodeURIComponent(reg.hip_id)}`;

  return {
    hipId: reg.hip_id,
    counterId: String(reg.counter_id || '1'),
    facilityName: reg.name,
    qrPayload,
  };
}


async function verifyAbha(facilityId, abhaInput) {
  const abhaNumber = normalizeAbhaNumber(abhaInput);
  if (!isValidAbhaNumber(abhaNumber)) {
    return { valid: false, formatted: formatAbhaNumber(abhaNumber), message: 'ABHA number must be exactly 14 digits' };
  }
  const local = (await pool.query(
    `SELECT id, uhid, name, age, gender, contact, address, abha_address
       FROM patients WHERE hospital_id::text = $1 AND abha_number = $2 LIMIT 1`,
    [facilityId, abhaNumber]
  )).rows[0];

  const isSandboxPending = process.env.USE_MOCK_SDC === 'true' || !process.env.ABDM_VERIFY_URL;

  const out = {
    valid: true,
    formatted: formatAbhaNumber(abhaNumber),
    verified: false,
    pendingSandbox: isSandboxPending,
    method: isSandboxPending ? 'PENDING_SANDBOX' : 'ABDM',
    existingPatient: local ? {
      patientId: String(local.id), uhid: local.uhid, name: local.name,
      ageYears: parseInt(String(local.age), 10) || null, gender: local.gender,
      contact: local.contact, address: local.address, abhaAddress: local.abha_address,
    } : null,
    profile: null,
  };

  if (isSandboxPending) {
    out.message = 'Pending Sandbox — ABDM Sandbox credentials not configured yet.';
    return out;
  }

  try {
    const token = await getAbdmToken();
    const data = await request(process.env.ABDM_VERIFY_URL, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'X-CM-ID': process.env.ABDM_CM_ID || 'sbx' },
      body: { healthIdNumber: abhaNumber },
      timeoutMs: 8000,
    });
    out.verified = !!(data?.exists ?? data?.verified ?? data?.healthIdNumber);
    out.pendingSandbox = false;
    out.method = 'ABDM';
    const pr = data?.profile || data;
    if (out.verified && pr?.name) {
      const a = pr.address || {};
      const addrStr = typeof a === 'string'
        ? a
        : [a.line, a.district || pr.districtName, a.state || pr.stateName, a.pincode].filter(Boolean).join(', ');
      out.profile = {
        name: pr.name,
        gender: mapGender(pr.gender),
        ageYears: ageYearsFrom(pr),
        abhaAddress: pr.healthId || pr.abhaAddress || pr.phrAddress || null,
        contact: pr.mobile || pr.contact || '',
        address: addrStr,
      };
    }
  } catch (e) {
    out.pendingSandbox = true;
    out.method = e.kind === 'network' ? 'OFFLINE_PENDING_SANDBOX' : 'PENDING_SANDBOX';
    out.message = e.message;
  }
  return out;
}





async function listInbox(facilityId) {
  const { rows } = await pool.query(
    `SELECT id, request_id, profile, patient_id, uhid, token_no, token_label, is_new_patient, created_at
       FROM abha_scan_inbox
      WHERE facility_id = $1 AND consumed = false AND created_at > now() - interval '2 hours'
      ORDER BY created_at DESC LIMIT 20`,
    [facilityId]
  );
  return rows.map((r) => ({
    id: r.id, requestId: r.request_id, ...r.profile,
    patientId: r.patient_id, uhid: r.uhid, tokenNo: r.token_no, tokenLabel: r.token_label,
    isNewPatient: r.is_new_patient, createdAt: r.created_at,
  }));
}

async function consumeInbox(facilityId, id) {
  const r = await pool.query('UPDATE abha_scan_inbox SET consumed = true WHERE id = $1 AND facility_id = $2', [id, facilityId]);
  return { consumed: r.rowCount > 0 };
}

/* ───────────── FHIR R4 Bundle ───────────── */
const uuid = () => crypto.randomUUID();
const urn = (id) => `urn:uuid:${id}`;
const FHIR_GENDER = { male: 'male', female: 'female', other: 'other' };

function parseBp(bp) {
  const m = String(bp || '').match(/(\d{2,3})\s*\/\s*(\d{2,3})/);
  return m ? { sys: Number(m[1]), dia: Number(m[2]) } : null;
}
const num = (v) => { const n = parseFloat(v); return Number.isFinite(n) ? n : null; };

/** Pure builder. Returns a FHIR R4 `document` Bundle (Composition first). */
function createFhirBundle(d) {
  if (!d?.patient?.name) throw new BridgeError(400, 'BAD_INPUT', 'patient.name is required');
  if (!d.facilityId) throw new BridgeError(400, 'BAD_INPUT', 'facilityId is required');

  const nowIso = new Date().toISOString();
  const when = d.encounter?.start || nowIso;
  const ids = { pat: uuid(), prac: uuid(), org: uuid(), enc: uuid(), comp: uuid() };
  const ref = (id) => ({ reference: urn(id) });
  const entries = [];
  const add = (id, resource) => { entries.push({ fullUrl: urn(id), resource: { ...resource, id } }); return ref(id); };

  // Organization
  add(ids.org, {
    resourceType: 'Organization',
    identifier: d.organization?.hipId ? [{ system: 'https://facility.ndhm.gov.in', value: d.organization.hipId }] : undefined,
    name: d.organization?.name || 'Health facility',
  });

  // Practitioner
  add(ids.prac, {
    resourceType: 'Practitioner',
    identifier: d.practitioner?.regNo ? [{ system: 'https://doctor.ndhm.gov.in', value: d.practitioner.regNo }] : undefined,
    name: [{ text: d.practitioner?.name || 'Medical Officer' }],
  });

  // Patient
  const pt = d.patient;
  const identifiers = [];
  if (pt.abhaNumber) {
    identifiers.push({
      type: { coding: [{ system: 'http://terminology.hl7.org/CodeSystem/v2-0203', code: 'MR', display: 'Medical record number' }] },
      system: 'https://healthid.ndhm.gov.in', value: normalizeAbhaNumber(pt.abhaNumber),
    });
  }
  if (pt.abhaAddress) identifiers.push({ system: 'https://healthid.ndhm.gov.in/address', value: pt.abhaAddress });
  if (pt.uhid) identifiers.push({ system: `urn:medflow:facility:${d.facilityId}:uhid`, value: pt.uhid });
  const patientRef = add(ids.pat, {
    resourceType: 'Patient',
    identifier: identifiers.length ? identifiers : undefined,
    name: [{ text: pt.name }],
    gender: FHIR_GENDER[String(pt.gender || '').toLowerCase()] || 'unknown',
    birthDate: pt.dob || undefined,
    telecom: pt.contact ? [{ system: 'phone', value: pt.contact, use: 'mobile' }] : undefined,
    address: pt.address ? [{ text: pt.address }] : undefined,
  });

  // Encounter
  const cls = { OPD: 'AMB', Emergency: 'EMER', IPD: 'IMP' }[d.encounter?.visitType] || 'AMB';
  const encounterRef = add(ids.enc, {
    resourceType: 'Encounter',
    status: 'finished',
    class: { system: 'http://terminology.hl7.org/CodeSystem/v3-ActCode', code: cls },
    subject: patientRef,
    participant: [{ individual: ref(ids.prac) }],
    period: { start: when, end: d.encounter?.end || nowIso },
    serviceProvider: ref(ids.org),
  });

  // Vitals → Observations
  const vitalRefs = [];
  const v = d.vitals || {};
  const vt = v.recordedAt || when;
  const obs = (code, display, valueQuantity, extra = {}) => add(uuid(), {
    resourceType: 'Observation', status: 'final',
    category: [{ coding: [{ system: 'http://terminology.hl7.org/CodeSystem/observation-category', code: 'vital-signs' }] }],
    code: { coding: [{ system: 'http://loinc.org', code, display }], text: display },
    subject: patientRef, encounter: encounterRef, effectiveDateTime: vt, valueQuantity, ...extra,
  });
  const bp = parseBp(v.bp);
  if (bp) {
    vitalRefs.push(obs('85354-9', 'Blood pressure panel', undefined, {
      valueQuantity: undefined,
      component: [
        { code: { coding: [{ system: 'http://loinc.org', code: '8480-6', display: 'Systolic blood pressure' }] }, valueQuantity: { value: bp.sys, unit: 'mmHg', system: 'http://unitsofmeasure.org', code: 'mm[Hg]' } },
        { code: { coding: [{ system: 'http://loinc.org', code: '8462-4', display: 'Diastolic blood pressure' }] }, valueQuantity: { value: bp.dia, unit: 'mmHg', system: 'http://unitsofmeasure.org', code: 'mm[Hg]' } },
      ],
    }));
  }
  if (num(v.pulse) !== null) vitalRefs.push(obs('8867-4', 'Heart rate', { value: num(v.pulse), unit: 'beats/minute', system: 'http://unitsofmeasure.org', code: '/min' }));
  if (num(v.temp) !== null) vitalRefs.push(obs('8310-5', 'Body temperature', { value: num(v.temp), unit: 'degF', system: 'http://unitsofmeasure.org', code: '[degF]' }));
  if (num(v.spo2) !== null) vitalRefs.push(obs('59408-5', 'Oxygen saturation in Arterial blood by Pulse oximetry', { value: num(v.spo2), unit: '%', system: 'http://unitsofmeasure.org', code: '%' }));

  // Conditions
  const conditionRefs = (d.diagnoses || []).map((dx) => {
    const text = typeof dx === 'string' ? dx : dx.text;
    const icd = typeof dx === 'string' ? null : dx.icd10;
    if (!text) return null;
    return add(uuid(), {
      resourceType: 'Condition',
      clinicalStatus: { coding: [{ system: 'http://terminology.hl7.org/CodeSystem/condition-clinical', code: 'active' }] },
      code: { coding: icd ? [{ system: 'http://hl7.org/fhir/sid/icd-10', code: icd, display: text }] : undefined, text },
      subject: patientRef, encounter: encounterRef, recordedDate: when,
    });
  }).filter(Boolean);

  // MedicationRequests
  const medRefs = (d.prescriptions || []).filter((m) => m?.name).map((m) => add(uuid(), {
    resourceType: 'MedicationRequest', status: 'active', intent: 'order',
    medicationCodeableConcept: { text: m.name },
    subject: patientRef, encounter: encounterRef, authoredOn: when, requester: ref(ids.prac),
    dosageInstruction: [{
      text: [m.dosage, m.duration ? `for ${m.duration}` : null].filter(Boolean).join(' '),
      additionalInstruction: m.note ? [{ text: m.note }] : undefined,
    }],
  }));

  // DiagnosticReports (+ result Observations)
  const reportRefs = (d.labReports || []).filter((r) => r?.name).map((r) => {
    const resultRefs = (r.results || []).map((x) => {
      const n = num(x.value);
      return add(uuid(), {
        resourceType: 'Observation', status: 'final',
        category: [{ coding: [{ system: 'http://terminology.hl7.org/CodeSystem/observation-category', code: 'laboratory' }] }],
        code: { text: x.name },
        subject: patientRef, encounter: encounterRef, effectiveDateTime: r.issuedAt || when,
        valueQuantity: n !== null && x.unit ? { value: n, unit: x.unit } : undefined,
        valueString: n !== null && x.unit ? undefined : String(x.value ?? ''),
        referenceRange: x.reference ? [{ text: String(x.reference) }] : undefined,
      });
    });
    return add(uuid(), {
      resourceType: 'DiagnosticReport', status: 'final',
      category: [{ coding: [{ system: 'http://terminology.hl7.org/CodeSystem/v2-0074', code: r.category === 'RAD' ? 'RAD' : 'LAB' }] }],
      code: { text: r.name },
      subject: patientRef, encounter: encounterRef,
      effectiveDateTime: r.issuedAt || when, issued: r.issuedAt || when,
      performer: [ref(ids.org)],
      result: resultRefs.length ? resultRefs : undefined,
      conclusion: r.conclusion || r.resultText || undefined,
    });
  });

  // Composition (must be first entry in a document bundle)
  const sections = [];
  if (conditionRefs.length) sections.push({ title: 'Diagnosis', code: { text: 'Diagnosis' }, entry: conditionRefs });
  if (medRefs.length) sections.push({ title: 'Medications', code: { text: 'Medication requests' }, entry: medRefs });
  if (vitalRefs.length) sections.push({ title: 'Vital signs', code: { text: 'Vital signs' }, entry: vitalRefs });
  if (reportRefs.length) sections.push({ title: 'Investigations', code: { text: 'Diagnostic reports' }, entry: reportRefs });
  if (d.advice) sections.push({ title: 'Advice', code: { text: 'Advice and follow-up' }, text: { status: 'generated', div: `<div xmlns="http://www.w3.org/1999/xhtml">${String(d.advice).replace(/[<>&]/g, '')}</div>` } });

  const composition = {
    fullUrl: urn(ids.comp),
    resource: {
      resourceType: 'Composition', id: ids.comp, status: 'final',
      type: { coding: [{ system: 'http://snomed.info/sct', code: '371530004', display: 'Clinical consultation report' }], text: 'OP Consultation Record' },
      subject: patientRef, encounter: encounterRef, date: nowIso,
      author: [ref(ids.prac)], title: 'Consultation Report', custodian: ref(ids.org),
      section: sections.length ? sections : undefined,
    },
  };

  const bundleId = uuid();
  return {
    resourceType: 'Bundle', id: bundleId,
    identifier: { system: 'urn:medflow:bundle', value: bundleId },
    type: 'document', timestamp: nowIso,
    entry: [composition, ...entries],
  };
}

/** Builds the bundle and queues it for the State Data Center. */
async function buildFhirBundle(consultationData, { queue = true } = {}) {
  const bundle = createFhirBundle(consultationData);
  if (!queue) return { bundle, queued: null };

  const d = consultationData;
  const fingerprint = crypto.createHash('sha1').update(JSON.stringify([
    d.patient?.uhid, d.encounter?.start, d.diagnoses, d.prescriptions, d.vitals, d.labReports,
  ])).digest('hex');
  const queued = await enqueue(pool, {
    facilityId: d.facilityId, targetSystem: 'ABHA', eventType: 'FHIR_OPD_BUNDLE',
    payload: { patientId: d.patientId || null, abhaNumber: d.patient.abhaNumber || null, hipId: d.organization?.hipId || null, bundle },
    idempotencyKey: `fhir:${fingerprint}`,
  });
  return { bundle, queued: { id: queued.id, status: queued.status, duplicate: queued.duplicate } };
}

module.exports = {
  handleScanAndShareWebhook, buildFhirBundle, createFhirBundle,
  getFacilityQr, verifyAbha, listInbox, consumeInbox,
  normalizeAbhaNumber, isValidAbhaNumber, formatAbhaNumber,
};
