// domain/icu.js - pure ICU rules (no React, no I/O): NEWS2 / qSOFA scoring and the Critical / Watch / Stable level.

const n = (x) => (x === '' || x === null || x === undefined || isNaN(Number(x)) ? null : Number(x));
export const toNum = n;

// NEWS2 uses SpO2 Scale 1 (not the hypercapnic / COPD Scale 2).
export function calculateICUScores({ hr, sbp, spo2, rr, temp, gcsTotal }) {
  const H = n(hr), S = n(sbp), O = n(spo2), R = n(rr), T = n(temp), G = n(gcsTotal);
  const pts = {
    rr: R === null ? 0 : R <= 8 ? 3 : R <= 11 ? 1 : R <= 20 ? 0 : R <= 24 ? 2 : 3,
    spo2: O === null ? 0 : O <= 91 ? 3 : O <= 93 ? 2 : O <= 95 ? 1 : 0,
    sbp: S === null ? 0 : S <= 90 ? 3 : S <= 100 ? 2 : S <= 110 ? 1 : S <= 219 ? 0 : 3,
    hr: H === null ? 0 : H <= 40 ? 3 : H <= 50 ? 1 : H <= 90 ? 0 : H <= 110 ? 1 : H <= 130 ? 2 : 3,
    temp: T === null ? 0 : T <= 35 ? 3 : T <= 36 ? 1 : T <= 38 ? 0 : T <= 39 ? 1 : 2,
    cns: G !== null && G < 15 ? 3 : 0,
  };
  const news2 = Object.values(pts).reduce((a, b) => a + b, 0);
  const qsofa = (R !== null && R >= 22 ? 1 : 0) + (S !== null && S <= 100 ? 1 : 0) + (G !== null && G < 15 ? 1 : 0);
  return { news2, qsofa, pts, redParam: Object.values(pts).some((p) => p === 3) };
}

// v = latest icu_vitals_log row (snake_case columns) or undefined.
export function evaluateIcu(v) {
  if (!v) return { level: 'Stable', reasons: [], news2: null, qsofa: null, gcsTotal: null, noData: true };
  const V = (k) => n(v[k]);
  const gcsTotal = V('gcs_e') && V('gcs_v') && V('gcs_m') ? V('gcs_e') + V('gcs_v') + V('gcs_m') : null;
  const s = calculateICUScores({ hr: V('hr'), sbp: V('sbp'), spo2: V('spo2'), rr: V('rr'), temp: V('temp'), gcsTotal });
  const reasons = [];
  if (V('spo2') !== null && V('spo2') < 90) reasons.push(`SpO2 ${V('spo2')}% (<90)`);
  if (V('sbp') !== null && V('sbp') < 90) reasons.push(`SBP ${V('sbp')} (<90, shock?)`);
  if (V('hr') !== null && (V('hr') > 130 || V('hr') < 45)) reasons.push(`HR ${V('hr')} (${V('hr') > 130 ? '>130' : '<45'})`);
  if (s.news2 >= 7) reasons.push(`NEWS2 ${s.news2} (>=7, emergency response)`);
  if (s.qsofa >= 2) reasons.push(`qSOFA ${s.qsofa}/3 (suspected sepsis/shock)`);
  const level = reasons.length ? 'Critical' : s.news2 >= 5 || s.qsofa >= 1 || s.redParam ? 'Watch' : 'Stable';
  return { level, reasons, ...s, gcsTotal };
}
