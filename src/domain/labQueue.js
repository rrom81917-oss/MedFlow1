// domain/labQueue.js
// Pure business rules for the Laboratory Desk. No React, no I/O: input in, output out.
import { labCategoryMatches } from './labTests';
import { isIndoorPatient } from './billing';

export const LAB_TABS = [
  { id: 'routine', label: 'Routine' },
  { id: 'urgent', label: 'Urgent' },
  { id: 'ipd', label: 'IPD' },
  { id: 'add', label: 'Add Pt' },
  { id: 'settings', label: 'Settings' },
];

export const REJECT_REASONS = [
  'Test Unavailable / Outsourced',
  'Sample Rejected / Hemolyzed',
  'Machine Down',
  'Insufficient Sample',
  'Wrong / Duplicate Order',
];

const norm = (s) => String(s || '').trim().toLowerCase();
const alnum = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');

// ---------- orders & queues ----------
export const orderedTests = (p) =>
  p.investigationsOrdered && p.investigationsOrdered.length > 0 ? p.investigationsOrdered : ['General Test'];

// Tests of this patient still waiting for the lab (not completed / rejected), limited to the lab's category filter.
export const pendingEntries = (p, categoryFilter = 'All') => {
  const done = p.completedTests || [];
  return orderedTests(p)
    .map((inv, idx) => ({ inv, idx }))
    .filter(({ inv }) => !done.includes(inv) && labCategoryMatches(categoryFilter, inv));
};

export const isUrgentOrder = (p) => p.labPriority === 'Urgent' || p.visitType === 'Emergency';
export const isIpdOrder = (p) => isIndoorPatient(p);

export const belongsToQueue = (p, queue) => {
  if (queue === 'urgent') return isUrgentOrder(p);
  if (queue === 'ipd') return isIpdOrder(p);
  return !isUrgentOrder(p) && !isIpdOrder(p); // routine = plain OPD
};

// UHID, name, ABHA number / address, ward, bed no.
export const matchesLabSearch = (p, query) => {
  if (!query || !query.trim()) return true;
  const q = query.trim().toLowerCase();
  const hay = [p.name, p.uhid, p.abhaNumber, p.abhaAddress, p.ward, p.bedNo, `${p.ward || ''} ${p.bedNo || ''}`];
  if (hay.some((h) => String(h || '').toLowerCase().includes(q))) return true;
  const qa = alnum(query);
  return qa.length >= 3 && [p.uhid, p.abhaNumber, p.abhaAddress].some((h) => alnum(h).includes(qa)); // "1234-5678" vs "12345678"
};

export const getLabQueue = (patients, queue, { categoryFilter = 'All', search = '' } = {}) =>
  patients
    .filter(
      (p) =>
        p.labStatus === 'Pending' &&
        belongsToQueue(p, queue) &&
        pendingEntries(p, categoryFilter).length > 0 &&
        matchesLabSearch(p, search)
    )
    .sort((a, b) => {
      if (queue === 'ipd') {
        const w = String(a.ward || '').localeCompare(String(b.ward || ''));
        if (w !== 0) return w;
        return String(a.bedNo || '').localeCompare(String(b.bedNo || ''), undefined, { numeric: true });
      }
      return (isUrgentOrder(b) ? 1 : 0) - (isUrgentOrder(a) ? 1 : 0);
    });

export const getLabCounts = (patients, categoryFilter = 'All') => {
  const live = patients.filter((p) => p.labStatus === 'Pending' && pendingEntries(p, categoryFilter).length > 0);
  return {
    routine: live.filter((p) => belongsToQueue(p, 'routine')).length,
    urgent: live.filter((p) => belongsToQueue(p, 'urgent')).length,
    ipd: live.filter((p) => belongsToQueue(p, 'ipd')).length,
    active: live.length, // unique patients (an urgent IPD order is listed in two tabs but counted once)
  };
};

// ---------- triage (accept / reject) ----------
export const getTriage = (p, inv) => (p.labTriage || {})[inv] || null;
export const isAccepted = (p, inv) => getTriage(p, inv)?.status === 'accepted';

// What happens to the patient once the lab has completed `completed` tests (same rules the old page used).
export const nextLabState = (p, completed) => {
  const allDone = orderedTests(p).every((inv) => completed.includes(inv));
  const wasDischarged = p.status === 'Discharged';
  return {
    allDone,
    status: allDone ? (p.status === 'IPD' ? 'IPD' : wasDischarged ? 'Discharged' : 'Doctor') : p.status,
    labStatus: allDone ? 'Completed' : 'Pending',
    pendingDoctorReview: allDone && wasDischarged ? true : p.pendingDoctorReview,
  };
};

// One test's result chunk. Format is unchanged from the old page (doctor / print views parse lab_results).
export const formatTestResult = (inv, rows) =>
  `${inv} [${rows.map((r) => `${r.name}: ${r.val || 'N/A'} (Ref: ${r.ref || 'N/A'})`).join(', ')}]`;

export const formatRejectionNote = (inv, reason) => `${inv}: REJECTED by Lab (${reason})`;

// ---------- test availability ----------
// "Complete Blood Count (CBC)" -> ['complete blood count (cbc)', 'complete blood count', 'cbc'], so the doctor's
// "CBC" and the catalogue's long name count as the same test.
export const testKeys = (name) => {
  const full = norm(name);
  if (!full) return [];
  const main = norm(full.split(' (')[0]);
  const alias = norm((full.match(/\(([^)]+)\)/) || [])[1]);
  return Array.from(new Set([full, main, alias].filter(Boolean)));
};

export const buildUnavailableKeys = (names) => new Set(names.flatMap(testKeys));
export const isTestUnavailable = (unavailableKeys, name) => testKeys(name).some((k) => unavailableKeys.has(k));

// Starting list for Settings -> Available Test List (the hospital can add more; names doctors order are merged in too).
export const DEFAULT_LAB_CATALOG = [
  // Pathology
  'Complete Blood Count (CBC)', 'Erythrocyte Sedimentation Rate (ESR)', 'Peripheral Smear', 'Coagulation profile',
  'Urine Routine & Microscopy', 'Urine Pregnancy Test (UPT)', 'Stool Routine',
  // Biochemistry
  'Random Blood Sugar', 'Fasting Blood Sugar', 'Post Prandial Blood Sugar', 'HbA1c',
  'Liver Function Test (LFT)', 'Renal Function Test (RFT)', 'Serum Creatinine', 'Blood Urea', 'Serum Uric Acid',
  'Lipid Profile', 'Serum Electrolytes', 'Serum Calcium', 'Thyroid Profile (T3/T4/TSH)', 'TSH', 'Troponin I', 'CK-MB',
  'CRP', 'Serum Amylase', 'Serum Bilirubin', 'Serum Ferritin', 'Vitamin D', 'Vitamin B12', 'Beta HCG', 'PSA', 'ABG',
  // Microbiology / serology
  'Widal Test', 'Malaria Antigen', 'Dengue NS1 Antigen', 'Dengue IgM/IgG', 'HIV Rapid Test', 'HBsAg', 'HCV Rapid Test',
  'VDRL', 'Typhidot', 'Blood Culture', 'Urine Culture & Sensitivity', 'Sputum for AFB', 'CBNAAT', 'Gram Stain',
  'COVID-19 Rapid Antigen',
  // Blood bank
  'Blood Group & Rh Typing', 'Cross Match', 'Coombs Test',
  // Radiology / cardiology
  'X-Ray Chest PA View', 'USG Abdomen & Pelvis', 'ECG', '2D Echo', 'CT Brain (NCCT)',
];

// ---------- reference ranges ----------
// "12-16 g/dL (F), 13-17 g/dL (M)" + gender -> { text: '13-17 g/dL', unit: 'g/dL' }
export const splitRef = (ref, gender) => {
  const src = String(ref || '').trim();
  if (!src) return { text: '', unit: '' };
  const g = String(gender || '').trim().toUpperCase()[0];
  const picks = [...src.matchAll(/([^,()]+?)\s*\((M|F)\)/g)].map((m) => ({ text: m[1].trim(), sex: m[2] }));
  const text = picks.length > 0 ? (picks.find((x) => x.sex === g) || picks[0]).text : src;
  const m = text.match(/^\s*[<>≤≥]?\s*[\d.]+(?:\s*-\s*[\d.]+)?%?\s*(.*)$/);
  const rest = (m ? m[1] : '').trim();
  const unit = rest && !/^[-\d]/.test(rest) ? rest.split(/\s+or\s+/)[0].trim() : '';
  return { text, unit };
};

// 'H' / 'L' / '' for a numeric value against the first "a-b" / "<b" / ">a" range in the reference text.
export const flagValue = (val, refText) => {
  const v = parseFloat(String(val ?? '').replace(/,/g, ''));
  if (Number.isNaN(v) || !refText || / or /i.test(refText)) return '';
  const range = refText.match(/([\d.]+)\s*-\s*([\d.]+)/);
  if (range) return v < parseFloat(range[1]) ? 'L' : v > parseFloat(range[2]) ? 'H' : '';
  const lt = refText.match(/[<≤]\s*([\d.]+)/);
  if (lt) return v > parseFloat(lt[1]) ? 'H' : '';
  const gt = refText.match(/[>≥]\s*([\d.]+)/);
  if (gt) return v < parseFloat(gt[1]) ? 'L' : '';
  return '';
};

// "25y" + "Female" -> "25/F"
export const formatAgeSex = (p) =>
  `${String(p.age ?? '').replace(/y$/i, '')}/${String(p.gender || '?').trim()[0]?.toUpperCase() || '?'}`;
