// domain/billing.js
// Pure business rules. No React, no I/O, no component state: input in, output out. Unit-tested.
// Extracted verbatim from App.jsx (refactor Phase 1).

export const getBilling = (p) => ({ items: [], payments: [], discount: 0, cleared: false, ...(p.billing || {}) });

export const isIndoorPatient = (p) => !!p.admittedAt || p.status === 'IPD' || p.status === 'Admission';
