// domain/history.js
// Pure business rules. No React, no I/O, no component state: input in, output out. Unit-tested.
// Extracted verbatim from App.jsx (refactor Phase 1).

export const splitHistory = (str) => (str || '').split(/\s*;\s*/).map(s => s.trim()).filter(Boolean);

export const buildSymptomsLine = (list, durations) =>
    list.map(s => {
      const d = durations[s.id];
      return d && d.num ? `${s.name} (${d.num} ${d.unit})` : s.name;
    }).join(', ');
