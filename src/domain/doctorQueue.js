// domain/doctorQueue.js - pure rules for the Doctor's Desk queue (no React, no I/O).

export const QUEUE_TABS = [
  { id: 'OPD', label: 'OPD' },
  { id: 'Emergency', label: 'Emergency' },
  { id: 'Reference', label: 'Referral' },
  { id: 'TeCHO', label: 'TeCHO+ Alert' },
];

// The consultation context still stores the old filter values ('All' | 'OPD' | 'Emergency' | 'Reference'); 'All' lands on OPD.
export const normalizeQueueTab = (filter) => (QUEUE_TABS.some((t) => t.id === filter) ? filter : 'OPD');

// Which visit types belong to a queue tab. OPD = everything that is not an emergency, TeCHO+ looks at all waiting patients.
export const matchesQueueTab = (patient, tab) => {
  if (tab === 'Emergency') return patient.visitType === 'Emergency';
  if (tab === 'OPD') return patient.visitType !== 'Emergency';
  return true;
};

// "32/F" style age / sex label ("40y" and "male" in old rows are tolerated).
export const ageSexLabel = (patient) => {
  const age = String(patient.age ?? '').trim();
  const g = String(patient.gender ?? '').trim();
  const sex = g ? g[0].toUpperCase() : '';
  if (age && sex) return `${age}/${sex}`;
  return age || sex || '';
};

// Highest severity of a TeCHO+ alert list: 'HIGH' | 'MEDIUM' | 'INFO' | null (no alerts).
export const topAlertSeverity = (alerts = []) => {
  if (!alerts.length) return null;
  if (alerts.some((a) => a.severity === 'HIGH')) return 'HIGH';
  if (alerts.some((a) => a.severity === 'MEDIUM')) return 'MEDIUM';
  return 'INFO';
};
