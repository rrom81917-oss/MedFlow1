// domain/pharmacyPricing.js
// Pure business rules. No React, no I/O, no component state: input in, output out. Unit-tested.
// Extracted verbatim from App.jsx (refactor Phase 1).

export const normDrug = (s) => String(s || '').toLowerCase()
  .replace(/\b(tab|tablet|cap|capsule|inj|injection|syp|syrup|neb|inhaler)\b\.?/g, ' ')
  .replace(/[^a-z0-9.% ]/g, ' ').replace(/\s+/g, ' ').trim();

export const invUnitPrice = (i) => (i && Number(i.price) > 0) ? Number(i.price) / (Number(i.price_per) || 1) : 0;
