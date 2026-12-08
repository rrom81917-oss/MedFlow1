// domain/pharmacyQueue.js
// Pure business rules for the Pharmacy desk (queues, counts, qty / inventory matching). No React, no I/O.
import { parseDurationDays } from './medications';
import { normDrug, invUnitPrice } from './pharmacyPricing';
import { getPendingPharmacyMeds } from './patientAccess';

export const PHARMACY_TABS = [
  { id: 'opd', label: 'OPD' },
  { id: 'ipd', label: 'IPD' },
  { id: 'urgent', label: 'Urgent' },
  { id: 'inventory', label: 'Inventory' },
];

const FREQ_MAP = { q4h: 6, q6h: 4, q8h: 3, q12h: 2, qid: 4, tds: 3, tid: 3, bd: 2, bid: 2, od: 1, qd: 1, hs: 1, stat: 1, sos: 1 };

// Suggested quantity to dispense from dosage ("1-0-1", "tds") and duration ("5 days").
export const guessQty = (m) => {
  const days = parseDurationDays(m.duration) || 1;
  const d = String(m.dosage || '').toLowerCase();
  let perDay = 1;
  const x = d.replace(/\s/g, '').match(/^(\d+(?:\.\d+)?)-(\d+(?:\.\d+)?)-(\d+(?:\.\d+)?)(?:-(\d+(?:\.\d+)?))?/);
  if (x) perDay = x.slice(1).reduce((s, v) => s + (parseFloat(v) || 0), 0);
  else {
    const k = Object.keys(FREQ_MAP).find((key) => new RegExp(`\\b${key}\\b`).test(d));
    if (k) perDay = FREQ_MAP[k];
  }
  return Math.max(Math.round(perDay * days), 1);
};

// Best inventory item for a prescribed drug name (exact > contains), preferring items that have a price.
export const findInventoryForDrug = (inventory, name) => {
  const n = normDrug(name);
  if (!n) return null;
  let best = null;
  let bestScore = 0;
  inventory.forEach((i) => {
    const base = normDrug(i.name);
    const full = normDrug(`${i.name} ${i.dose || ''}`);
    let score = 0;
    if (full === n || base === n) score = 100;
    else if (base.length >= 4 && n.includes(base)) score = 60 + base.length;
    else if (n.length >= 4 && base.includes(n)) score = 50 + n.length;
    if (score > 0 && Number(i.price) > 0) score += 5;
    if (score > bestScore) {
      best = i;
      bestScore = score;
    }
  });
  return best;
};

export const unitPriceOf = invUnitPrice;

export const isEmergencyRx = (p) => p.visitType === 'Emergency';
export const isUrgentRequest = (r) => r.priority === 'Urgent';
export const pendingRequests = (p, urgent) =>
  (p.ipdDrugRequests || []).filter((r) => r.status === 'Pending' && isUrgentRequest(r) === urgent);

const has = (hay, q) => String(hay || '').toLowerCase().includes(q);

// fields: which of uhid / name / doctor / ward / bed the search box covers on this tab.
export const matchesPharmacySearch = (p, query, doctorName, fields) => {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return true;
  return (
    (fields.includes('uhid') && has(p.uhid, q)) ||
    (fields.includes('name') && has(p.name, q)) ||
    (fields.includes('doctor') && has(doctorName, q)) ||
    (fields.includes('ward') && has(p.ward, q)) ||
    (fields.includes('bed') && (has(p.bedNo, q) || has(`${p.ward || ''} ${p.bedNo || ''}`, q)))
  );
};

const byWardBed = (a, b) =>
  String(a.patient.ward || '').localeCompare(String(b.patient.ward || '')) ||
  String(a.patient.bedNo || '').localeCompare(String(b.patient.bedNo || ''), undefined, { numeric: true });

// OPD: prescriptions waiting at the counter (not emergency, not an admitted patient's discharge meds).
export const getOpdQueue = (patients, search, doctorOf) =>
  patients
    .filter((p) => p.status === 'Pharmacy' && !p.admittedAt && !isEmergencyRx(p))
    .filter((p) => matchesPharmacySearch(p, search, doctorOf(p), ['uhid', 'name', 'doctor']))
    .map((patient) => ({ patient, kind: 'rx' }));

// IPD: routine ward drug requests + take-home (discharge) medicines of admitted patients.
export const getIpdQueue = (patients, search, doctorOf) => {
  const fields = ['uhid', 'name', 'ward', 'bed', 'doctor'];
  const reqs = patients
    .filter((p) => p.status === 'IPD' && pendingRequests(p, false).length > 0)
    .map((patient) => ({ patient, kind: 'requests', requests: pendingRequests(patient, false) }));
  const discharge = patients
    .filter((p) => p.status === 'Pharmacy' && !!p.admittedAt)
    .map((patient) => ({ patient, kind: 'rx' }));
  return [...reqs, ...discharge].filter((e) => matchesPharmacySearch(e.patient, search, doctorOf(e.patient), fields)).sort(byWardBed);
};

// Urgent: STAT ward requests + emergency-visit prescriptions.
export const getUrgentQueue = (patients, search, doctorOf) => {
  const fields = ['uhid', 'name', 'ward', 'bed', 'doctor'];
  const reqs = patients
    .filter((p) => p.status === 'IPD' && pendingRequests(p, true).length > 0)
    .map((patient) => ({ patient, kind: 'requests', requests: pendingRequests(patient, true) }));
  const rx = patients
    .filter((p) => p.status === 'Pharmacy' && !p.admittedAt && isEmergencyRx(p))
    .map((patient) => ({ patient, kind: 'rx' }));
  return [...reqs, ...rx].filter((e) => matchesPharmacySearch(e.patient, search, doctorOf(e.patient), fields));
};

export const getPharmacyCounts = (patients) => {
  const noDoc = () => '';
  const opd = getOpdQueue(patients, '', noDoc);
  const ipd = getIpdQueue(patients, '', noDoc);
  const urgent = getUrgentQueue(patients, '', noDoc);
  const ids = new Set([...opd, ...ipd, ...urgent].map((e) => e.patient.id));
  return { opd: opd.length, ipd: ipd.length, urgent: urgent.length, pending: ids.size };
};

export const medsOf = getPendingPharmacyMeds;

// Stock state of one inventory row: expired / expiring (<= 90 d) / low / ok.
export const stockStatus = (item, now = Date.now()) => {
  const daysLeft = item.expiry_date ? Math.ceil((new Date(item.expiry_date) - now) / 86400000) : null;
  if (daysLeft !== null && daysLeft < 0) return { key: 'expired', daysLeft };
  if (daysLeft !== null && daysLeft <= 90) return { key: 'expiring', daysLeft };
  if ((Number(item.stock) || 0) <= (item.lowStockThreshold ?? 30)) return { key: 'low', daysLeft };
  return { key: 'ok', daysLeft };
};
