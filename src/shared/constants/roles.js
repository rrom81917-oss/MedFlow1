// shared/constants/roles.js
// Static data. No React, no I/O.
// Extracted verbatim from App.jsx (refactor Phase 1).

export const ROLE_LIST = [
  { id: 'admin', label: 'Admin (Settings)' },
  { id: 'reception', label: 'Reception', children: [
    { id: 'reception_opd', label: 'Reception - OPD', sub: 'opd' },
    { id: 'reception_emergency', label: 'Reception - Emergency', sub: 'emergency' },
    { id: 'reception_admission', label: 'Reception - Admission Desk', sub: 'admission' },
    { id: 'reception_dashboard', label: 'Reception - Dashboard', sub: 'dashboard' },
    { id: 'reception_billing', label: 'Reception - Billing', sub: 'billing' },
  ]},
  { id: 'nursing', label: 'Nursing Station' },
  { id: 'doctor', label: 'CONSULTANT / DOCTOR ' },
  { id: 'ipd_ward', label: 'IPD Nursing (Ward)' },
  { id: 'lab', label: 'Laboratory' },
  { id: 'pharmacy', label: 'Pharmacy' },
];

export const ALL_ROLE_ITEMS = ROLE_LIST.flatMap(r => r.children ? r.children : [r]);

export const ROLE_TABS = {
  admin: ['settings'],
  reception_opd: ['reception'],
  reception_emergency: ['reception'],
  reception_admission: ['reception'],
  reception_dashboard: ['reception'],
  reception_billing: ['reception'],
  nursing: ['nursing'],
  doctor: ['doctor', 'review', 'ipd'],
  ipd_doctor: ['doctor', 'review', 'ipd'],
  ipd_ward: ['ipd_nurse'],
  lab: ['lab'],
  pharmacy: ['pharmacy'],
};
