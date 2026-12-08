// domain/medications.js
// Pure business rules. No React, no I/O, no component state: input in, output out. Unit-tested.
// Extracted verbatim from App.jsx (refactor Phase 1).

export const parseDurationDays = (str) => {
  const s = String(str || '').toLowerCase().trim();
  if (!s) return null;                       // duration nathi => ongoing (counter nahi)
  if (/stat|sos|once|single/.test(s)) return 1;
  const m = s.match(/(\d+(?:\.\d+)?)\s*(day|d|week|wk|w|month|mo|m)?/);
  if (!m) return null;
  const n = parseFloat(m[1]);
  const u = m[2] || 'day';
  if (u.startsWith('w')) return Math.round(n * 7);
  if (u.startsWith('mo') || u === 'm') return Math.round(n * 30);
  return Math.round(n);
};

// ---- moved from App.jsx (Phase 5) ----
// ===== MEDICINE COURSE TRACKING =====

export const getMedProgress = (m) => {
  const total = m.totalDays !== undefined ? m.totalDays : parseDurationDays(m.duration);
  return { dayNo: m.dayNo || 1, total: total || null };
};

// Last day ni jey meds haji pharmacy ne request nathi thai, tena request auto banavo
export const autoQueueDayMeds = (days, requests) => {
  const lastId = days[days.length - 1]?.id;
  const newReqs = [];
  const outDays = days.map(d => ({
    ...d,
    meds: (d.meds || []).map(m => {
      if (m.requested || d.id !== lastId) return m;
      const pr = getMedProgress(m);
      newReqs.push({
        id: Date.now() + Math.random(),
        name: `${m.name}${m.dosage ? ' — ' + m.dosage : ''} (${d.label}${pr.total ? `: day ${pr.dayNo}/${pr.total}` : ''})`,
        drugName: m.name,
        status: 'Pending',
        requestedAt: new Date().toLocaleString('en-IN'),
        auto: true,
        dayId: d.id,
        medId: m.id,
      });
      return { ...m, requested: true };
    }),
  }));
  return { days: outDays, requests: [...requests, ...newReqs] };
};
