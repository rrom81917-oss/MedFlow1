// domain/ipdNursing.js
// Pure rules for the IPD Ward Desk: bed order, MAR slots, abnormal-vitals flags, I/O totals, lab sample stages,
// ward notifications and the discharge checklist. No React, no I/O: input in, output out.
import { orderedTests } from './labQueue';

// ---------- beds ----------
// "7" -> "Bed-07"; "Bed-03" stays as typed.
export const bedLabel = (bedNo) => {
  const b = String(bedNo ?? '').trim();
  if (!b) return 'No bed';
  return /^\d+$/.test(b) ? `Bed-${b.padStart(2, '0')}` : b;
};

const bedNumber = (bedNo) => {
  const m = String(bedNo ?? '').match(/\d+/);
  return m ? parseInt(m[0], 10) : Number.MAX_SAFE_INTEGER;
};

// strictly by bed number (Bed-01, Bed-02 ...), never alphabetical by name
export const sortByBed = (patients) =>
  [...patients].sort((a, b) => bedNumber(a.bedNo) - bedNumber(b.bedNo) || String(a.bedNo || '').localeCompare(String(b.bedNo || '')));

export const matchesBedSearch = (p, query) => {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return true;
  const qDigits = q.replace(/[^0-9]/g, '');
  const bedHit =
    String(p.bedNo || '').toLowerCase().includes(q) ||
    bedLabel(p.bedNo).toLowerCase().includes(q) ||
    (qDigits !== '' && /bed/.test(q) && bedNumber(p.bedNo) === parseInt(qDigits, 10));
  return bedHit || String(p.uhid || '').toLowerCase().includes(q) || String(p.name || '').toLowerCase().includes(q);
};

export const admittedInWard = (patients, ward) => patients.filter((p) => p.status === 'IPD' && (!ward || p.ward === ward));

// { occupied, capacity } for one ward, or for all wards when no ward is locked
export const bedOccupancy = (patients, wards, ward) => {
  const list = ward ? (wards || []).filter((w) => w.name === ward) : wards || [];
  return {
    occupied: admittedInWard(patients, ward).length,
    capacity: list.reduce((s, w) => s + (Number(w.capacity) || 0), 0),
  };
};

// ---------- MAR ----------
export const MAR_SLOTS = [
  { id: 'morning', label: 'Morning', time: '8 AM', hour: 8 },
  { id: 'afternoon', label: 'Afternoon', time: '2 PM', hour: 14 },
  { id: 'night', label: 'Night', time: '8 PM', hour: 20 },
];
export const STAT_SLOT = { id: 'stat', label: 'STAT / SOS', time: 'now', hour: null };
const SLOT_BY_ID = Object.fromEntries([...MAR_SLOTS, STAT_SLOT].map((s) => [s.id, s]));
export const slotInfo = (id) => SLOT_BY_ID[id];

// Which administration slots a prescription means: "1-0-1" -> morning + night, "tds" -> all three, "stat" -> STAT.
export const doseSlots = (dosage) => {
  const d = String(dosage || '').toLowerCase().replace(/\s/g, '');
  const pattern = d.match(/^(\d+(?:\.\d+)?)-(\d+(?:\.\d+)?)-(\d+(?:\.\d+)?)/);
  if (pattern) {
    const ids = ['morning', 'afternoon', 'night'].filter((_, i) => parseFloat(pattern[i + 1]) > 0);
    return ids.length > 0 ? ids : ['morning'];
  }
  if (/\b(stat|sos)\b/.test(String(dosage || '').toLowerCase())) return ['stat'];
  if (/(qid|q4h|q6h|tds|tid|q8h)/.test(d)) return ['morning', 'afternoon', 'night'];
  if (/(bd|bid|q12h)/.test(d)) return ['morning', 'night'];
  if (/(hs|bedtime)/.test(d)) return ['night'];
  return ['morning']; // once daily / unclear: one slot the nurse can still tick
};

// Slots of one medicine with who gave it when. Old records only have `given: true` (no timestamp).
export const medSlots = (med) => {
  const admin = med.administrations || [];
  const legacyGiven = !!med.given && admin.length === 0;
  return doseSlots(med.dosage).map((slot) => {
    const a = admin.find((x) => x.slot === slot);
    return { slot, given: !!a || legacyGiven, admin: a || null, legacy: legacyGiven };
  });
};

export const isMedComplete = (med) => medSlots(med).every((s) => s.given);

// 'overdue' (30+ min past), 'due' (from 60 min before until 30 min after), 'later', 'given'
export const slotState = (slot, given, now = new Date()) => {
  if (given) return 'given';
  if (slot === 'stat') return 'overdue';
  const info = SLOT_BY_ID[slot];
  const at = new Date(now);
  at.setHours(info.hour, 0, 0, 0);
  const diffMin = (now - at) / 60000;
  if (diffMin >= 30) return 'overdue';
  if (diffMin > -60) return 'due';
  return 'later';
};

// counts of not-yet-given doses that are overdue / due in the next hour, on the patient's current (last) day
export const dueSummary = (patient, now = new Date(), day = null) => {
  const d = day || (patient.dailyOrders || [])[(patient.dailyOrders || []).length - 1];
  const out = { overdue: 0, due: 0 };
  (d?.meds || []).forEach((m) =>
    medSlots(m).forEach((s) => {
      const st = slotState(s.slot, s.given, now);
      if (st === 'overdue') out.overdue += 1;
      else if (st === 'due') out.due += 1;
    })
  );
  return out;
};

// ---------- vitals ----------
const num = (v) => parseFloat(String(v ?? '').replace(/[^0-9.\-]/g, ''));
const toF = (t) => (t > 0 && t <= 45 ? t * 1.8 + 32 : t); // someone typed Celsius

// 'red' | 'amber' | '' for one reading of one vital
export const flagVital = (kind, value) => {
  if (value === undefined || value === null || String(value).trim() === '') return '';
  if (kind === 'bp') {
    const m = String(value).match(/(\d+)\s*\/\s*(\d+)/);
    if (!m) return '';
    const [sys, dia] = [parseInt(m[1], 10), parseInt(m[2], 10)];
    if (sys >= 180 || dia >= 110 || sys < 90 || dia < 60) return 'red';
    if (sys >= 140 || dia >= 90) return 'amber';
    return '';
  }
  const n = num(value);
  if (Number.isNaN(n)) return '';
  if (kind === 'spo2') return n < 90 ? 'red' : n < 94 ? 'amber' : '';
  if (kind === 'temp') {
    const f = toF(n);
    return f > 102 || f < 95 ? 'red' : f > 100 ? 'amber' : '';
  }
  if (kind === 'pulse') return n > 120 || n < 50 ? 'red' : n > 100 || n < 60 ? 'amber' : '';
  if (kind === 'rbs') return n < 70 || n > 300 ? 'red' : n > 180 ? 'amber' : '';
  return '';
};

// ---------- intake / output ----------
export const IO_KINDS = {
  intake: ['IV Fluid', 'Oral', 'Blood / Product'],
  output: ['Urine', 'Drain', 'Vomit / RT'],
};

export const ioTotals = (day) => {
  const log = day?.ioLog || [];
  const sum = (f) => log.filter(f).reduce((s, e) => s + (Number(e.ml) || 0), 0);
  const intake = sum((e) => e.type === 'intake');
  const output = sum((e) => e.type === 'output');
  return {
    intake,
    output,
    ivFluid: sum((e) => e.type === 'intake' && e.kind === 'IV Fluid'),
    urine: sum((e) => e.type === 'output' && e.kind === 'Urine'),
    balance: intake - output,
  };
};

// ---------- lab samples ----------
const HINTS = [
  [/blood culture|culture.*blood/i, 'Blood culture bottles (aerobic + anaerobic) — before antibiotics'],
  [/urine.*culture|culture.*urine/i, 'Sterile urine container (mid-stream)'],
  [/urine|stool|sputum|afb/i, 'Sterile container'],
  [/cbc|haemogram|hemogram|esr|hba1c|peripheral|smear/i, 'EDTA tube (purple)'],
  [/rft|renal|kft|kidney|lft|liver|lipid|electrolyte|sodium|potassium|calcium|urea|creatinine|bilirubin|sgot|sgpt|troponin|ck-mb|crp|amylase|vitamin|ferritin|thyroid|tsh|widal|dengue|hiv|hbsag|hcv|vdrl|typhidot|malaria/i, 'Plain / gel tube (yellow-red)'],
  [/rbs|fbs|ppbs|sugar|glucose/i, 'Fluoride tube (grey)'],
  [/pt|inr|aptt|coag/i, 'Citrate tube (blue) — fill to the mark'],
  [/abg|gas/i, 'Heparinised syringe — on ice, no air bubbles'],
  [/group|cross|coomb|rh/i, 'EDTA tube (purple) + plain tube for cross-match'],
];
export const sampleHint = (test) => (HINTS.find(([re]) => re.test(test)) || [null, 'As per lab instruction'])[1];

// The report text the lab saved for one test ("CBC [Hemoglobin (Hb): 13.5 (Ref: ...)]")
export const extractReport = (labResults, test) => {
  const part = String(labResults || '').split('; ').find((p) => p.includes(`${test} [`));
  return part ? part.replace(/^(RADIOLOGY|DIAGNOSTIC LAB \(Path\/Micro\/Biochem\)):\s*/, '') : '';
};

// ordered -> collected (sample sent) -> accepted (by lab) -> ready (report) | rejected (by lab)
export const labStage = (patient, test) => {
  const triage = (patient.labTriage || {})[test];
  const done = (patient.completedTests || []).includes(test);
  const collected = ((patient.labSample || {}).tests || {})[test];
  if (triage?.status === 'rejected') return { stage: 'rejected', reason: triage.reason || '', at: triage.at };
  if (done) return { stage: 'ready', at: triage?.resultAt };
  if (triage?.status === 'accepted') return { stage: 'accepted', at: triage.at, collected };
  if (collected) return { stage: 'collected', at: collected.at, by: collected.by };
  return { stage: 'ordered' };
};

export const patientLabTests = (patient) =>
  (patient.investigationsOrdered || []).length > 0 ? orderedTests(patient) : [];

// tests ordered by the doctor that still need a sample from the ward
export const pendingSampleTests = (patient) =>
  patient.labStatus === 'Pending' || patient.status === 'IPD'
    ? patientLabTests(patient).filter((t) => labStage(patient, t).stage === 'ordered')
    : [];

// ---------- ward notifications ----------
// Things the ward should notice: a requested drug marked Sent, or a finalized lab report.
export const wardUpdates = (patient) => {
  const out = [];
  (patient.ipdDrugRequests || []).forEach((r) => {
    if (r.status === 'Sent') out.push({ key: `drug:${patient.id}:${r.id}`, type: 'drug', patient, text: `${r.name} — Sent by Pharmacy` });
  });
  patientLabTests(patient).forEach((t) => {
    const st = labStage(patient, t).stage;
    if (st === 'ready') out.push({ key: `lab:${patient.id}:${t}`, type: 'lab', patient, text: `${t} — report ready` });
    if (st === 'rejected') out.push({ key: `labrej:${patient.id}:${t}`, type: 'lab', patient, text: `${t} — rejected by lab` });
  });
  return out;
};

// ---------- discharge readiness ----------
export const DISCHARGE_ITEMS = [
  { key: 'summary', label: 'Discharge summary prepared by doctor' },
  { key: 'advice', label: 'Discharge advice & take-home medicines explained' },
  { key: 'lines', label: 'IV cannula / catheter removed' },
  { key: 'meds', label: 'All due medications given', auto: true },
  { key: 'labs', label: 'No pending lab samples / reports', auto: true },
  { key: 'pharmacy', label: 'No pharmacy requests pending', auto: true },
  { key: 'bill', label: 'Bill cleared / settled' },
  { key: 'counselling', label: 'Patient & attendant counselled, follow-up date given' },
];

export const dischargeChecklist = (patient, now = new Date()) => {
  const manual = patient.wardNotes?.discharge?.items || {};
  const day = (patient.dailyOrders || [])[(patient.dailyOrders || []).length - 1];
  const auto = {
    meds: dueSummary(patient, now, day).overdue === 0,
    labs: patientLabTests(patient).every((t) => ['ready', 'rejected'].includes(labStage(patient, t).stage)),
    pharmacy: !(patient.ipdDrugRequests || []).some((r) => r.status === 'Pending'),
  };
  const items = DISCHARGE_ITEMS.map((i) => ({ ...i, done: i.auto ? auto[i.key] : !!manual[i.key] }));
  return { items, done: items.filter((i) => i.done).length, total: items.length };
};

export const SHIFTS = ['Morning', 'Evening', 'Night'];
export const currentShift = (now = new Date()) => {
  const h = now.getHours();
  return h >= 6 && h < 14 ? 'Morning' : h >= 14 && h < 20 ? 'Evening' : 'Night';
};
