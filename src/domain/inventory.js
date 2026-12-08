// domain/inventory.js
// Pure business rules. No React, no I/O, no component state: input in, output out. Unit-tested.
// Extracted verbatim from App.jsx (refactor Phase 1).

export const normalizeExpiry = (s) => {
  s = String(s || '').trim();
  if (!s) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  let m = s.match(/^(\d{1,2})[\/-](\d{4})$/);
  if (m) {
    const last = new Date(Number(m[2]), Number(m[1]), 0).getDate();
    return `${m[2]}-${m[1].padStart(2, '0')}-${String(last).padStart(2, '0')}`;
  }
  m = s.match(/^(\d{1,2})[\/-](\d{1,2})[\/-](\d{4})$/);
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return '';
};
