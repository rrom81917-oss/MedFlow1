'use strict';
// CareLink <-> MedFlow link (CareLink runs in its OWN Supabase project).
//  - CareLink online bookings of the hospital whose MedFlow code == hospital_settings.hospital_code -> Reception "Online" tab
//  - MedFlow active departments + duty doctors -> CareLink hospital (orgs.data), throttled
// Needs env on the backend: CARELINK_SUPABASE_URL, CARELINK_SERVICE_KEY (CareLink project's service_role key)
const { pool } = require('../../lib/db.cjs');

const cfg = () => {
  const url = (process.env.CARELINK_SUPABASE_URL || '').replace(/\/$/, '');
  const key = process.env.CARELINK_SERVICE_KEY || '';
  return url && key ? { url, key } : null;
};

async function cl(path, { method = 'GET', body, prefer } = {}) {
  const c = cfg();
  const headers = { apikey: c.key, Authorization: `Bearer ${c.key}`, 'Content-Type': 'application/json' };
  if (prefer) headers.Prefer = prefer;
  const res = await fetch(`${c.url}/rest/v1/${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error(`CareLink ${method} ${path.split('?')[0]} -> ${res.status} ${(await res.text()).slice(0, 200)}`);
  return method === 'GET' || prefer?.includes('return=representation') ? res.json() : null;
}

const slug = (s) => lc(s).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
const lc = (s) => String(s || '').trim().toLowerCase();

async function facilityCode(facilityId) {
  const r = await pool.query('SELECT hospital_code::text AS code, departments::jsonb AS departments FROM hospital_settings WHERE hospital_id::text = $1 LIMIT 1', [String(facilityId)]);
  return r.rows[0] || null;
}

async function orgsForCode(code) {
  const rows = await cl('orgs?kind=eq.hospital&medflow_code=not.is.null&select=id,name,medflow_code,data');
  return rows.filter((o) => lc(o.medflow_code) === lc(code));
}

/* MedFlow departments (active) + each department's duty doctor -> CareLink hospital settings/doctors */
function buildOrgData(org, depts) {
  const data = org.data && typeof org.data === 'object' ? { ...org.data } : {};
  const curDepts = Array.isArray(data.settings?.depts) ? data.settings.depts : [];
  const curDocs = Array.isArray(data.doctors) ? data.doctors : [];
  const newDepts = []; const mfDocs = []; const mfIds = new Set();
  for (const d of Array.isArray(depts) ? depts : []) {
    const name = String(d?.name || '').trim(); if (!name) continue;
    const active = d.active === true;
    const old = curDepts.find((x) => lc(x.name) === lc(name)) || { symptoms: [] };
    newDepts.push({ ...old, id: old.id || `mf-${slug(name)}`, name, active, mf: true });
    const doc = String(d.doctorName || '').trim();
    if (active && doc) {
      const id = `mf-${slug(name)}-${slug(doc)}`; mfIds.add(id);
      const oldDoc = curDocs.find((x) => x.id === id) || {};
      mfDocs.push({ qualification: '', experience: 0, fee: 0, advance: null, slots: [], home: false, video: false, reg: '', bio: '', interests: '', achievements: '', ...oldDoc, id, hospitalId: org.id, name: doc, dept: name, active: true, mf: true });
    }
  }
  for (const x of curDepts) if (!newDepts.some((n) => lc(n.name) === lc(x.name))) newDepts.push(x);
  const keep = curDocs.filter((x) => !mfIds.has(x.id)).map((x) => (x.mf ? { ...x, active: false } : x));
  data.settings = { ...(data.settings || {}), depts: newDepts };
  data.doctors = [...keep, ...mfDocs];
  return data;
}

const lastSync = new Map();
async function syncDeptDoctors(facilityId, orgs, depts) {
  const k = String(facilityId);
  if (Date.now() - (lastSync.get(k) || 0) < 60_000) return;
  lastSync.set(k, Date.now());
  for (const org of orgs) {
    const next = buildOrgData(org, depts);
    if (JSON.stringify(next) !== JSON.stringify(org.data || {})) {
      await cl(`orgs?id=eq.${encodeURIComponent(org.id)}`, { method: 'PATCH', body: { data: next } });
    }
  }
}

const digits = (s) => String(s || '').replace(/\D/g, '');

async function listInbox(facilityId) {
  if (!cfg()) return { items: [], configured: false };
  const hs = await facilityCode(facilityId);
  if (!hs?.code) return { items: [], configured: true };
  const orgs = await orgsForCode(hs.code);
  if (!orgs.length) return { items: [], configured: true };
  syncDeptDoctors(facilityId, orgs, hs.departments).catch((e) => console.error('[carelink] sync', e.message));

  const since = new Date(Date.now() - 3 * 86400_000).toISOString();
  const ids = orgs.map((o) => `"${o.id}"`).join(',');
  const rows = await cl(`appointments?hospital_id=in.(${encodeURIComponent(ids)})&created_at=gte.${encodeURIComponent(since)}&walkin=eq.false&order=created_at.desc&limit=100&select=*`);
  const live = rows.filter((a) => !/^cancel/i.test(a.status || '') && !/completed/i.test(a.status || ''));
  if (!live.length) return { items: [], configured: true };
  const done = await pool.query('SELECT appointment_id FROM carelink_consumed WHERE facility_id = $1 AND appointment_id = ANY($2::text[])', [String(facilityId), live.map((a) => a.id)]);
  const doneSet = new Set(done.rows.map((r) => r.appointment_id));
  // bookings the Edge Function already put in abha_scan_inbox are shown from there (avoid duplicates)
  const inbox = await pool.query('SELECT request_id FROM abha_scan_inbox WHERE facility_id::text = $1 AND request_id = ANY($2::text[])', [String(facilityId), live.map((a) => `CARELINK-${a.id}`)]).catch(() => ({ rows: [] }));
  const inInbox = new Set(inbox.rows.map((r) => r.request_id));
  const items = live.filter((a) => !doneSet.has(a.id) && !inInbox.has(`CARELINK-${a.id}`)).map((a) => {
    const d = a.data || {};
    const abha = digits(d.abha);
    const profile = {
      source: 'CareLink', name: d.patientName || '', age: d.age ?? '', gender: d.gender || '', mobile: d.mobile || '', address: d.address || '',
      abha_number: abha || null, department: d.department || d.dept || '', doctor_name: d.doctorName || '', appointment_date: d.date || '', slot: d.slot || '',
      symptoms: d.symptoms || '', carelink_patient_id: a.patient_id || d.patientId || null, carelink_appointment_id: a.id,
    };
    return {
      id: `cl:${a.id}`, requestId: `CARELINK-${a.id}`, patientId: null, uhid: null, abhaNumber: abha, abhaAddress: '', tokenLabel: '',
      name: profile.name, ageYears: profile.age, gender: profile.gender, contact: profile.mobile, address: profile.address,
      department: profile.department, doctorName: profile.doctor_name, source: 'CareLink',
      carelinkPatientId: profile.carelink_patient_id, carelinkAppointmentId: a.id, appointmentDate: profile.appointment_date, slot: profile.slot, profile,
    };
  });
  return { items, configured: true };
}

async function consume(facilityId, appointmentId) {
  await pool.query('INSERT INTO carelink_consumed (facility_id, appointment_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [String(facilityId), String(appointmentId)]);
  return { ok: true };
}

module.exports = { listInbox, consume, buildOrgData };
