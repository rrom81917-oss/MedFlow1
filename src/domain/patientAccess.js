// domain/patientAccess.js
// Pure business rules. No React, no I/O, no component state: input in, output out. Unit-tested.
// Extracted verbatim from App.jsx (refactor Phase 1).

export const matchesSearch = (patient, query) => {
  if (!query || !query.trim()) return true;
  const q = query.trim().toLowerCase();
  return (patient.name || '').toLowerCase().includes(q) ||
      (patient.uhid || '').toLowerCase().includes(q);
};

export const getLatestVitals = (patient) => {
  const days = patient.dailyOrders || [];
  for (let i = days.length - 1; i >= 0; i--) {
    const log = days[i].vitalsLog || [];
    if (log.length > 0) return log[log.length - 1];
  }
  return patient.vitals || null;
};

export const getMedGivenStats = (patient) => {
  let total = 0, given = 0;
  (patient.dailyOrders || []).forEach(day => {
    (day.meds || []).forEach(m => {
      total += 1;
      if (m.given) given += 1;
    });
  });
  return { total, given, pending: total - given };
};

export const getPendingPharmacyMeds = (patient) => {
// IPD patient: take-home medicines on discharge ticked by doctor, or empty if none
if (patient.admittedAt) return patient.dischargeMeds || [];
// OPD patient: full prescription
return patient.prescriptions || [];
};

export const getNoteType = (p) =>
 p?.deliveryDetails?.noteType || (p?.deliveryDetails?.modeOfDelivery ? 'delivery' : 'none');
