import { describe, it, expect } from 'vitest';
import { calculateICUScores, evaluateIcu } from '../icu';

describe('calculateICUScores', () => {
  it('normal vitals -> NEWS2 0, qSOFA 0', () => {
    const r = calculateICUScores({ hr: 80, sbp: 120, spo2: 98, rr: 16, temp: 37, gcsTotal: 15 });
    expect(r.news2).toBe(0);
    expect(r.qsofa).toBe(0);
  });
  it('shock + hypoxia -> high NEWS2 and qSOFA >= 2', () => {
    const r = calculateICUScores({ hr: 135, sbp: 85, spo2: 85, rr: 28, temp: 39.5, gcsTotal: 12 });
    expect(r.news2).toBeGreaterThanOrEqual(7);
    expect(r.qsofa).toBe(3);
  });
});

describe('evaluateIcu', () => {
  it('no reading -> Stable with noData flag', () => {
    expect(evaluateIcu(undefined).noData).toBe(true);
  });
  it('SpO2 85 and SBP 85 -> Critical', () => {
    const e = evaluateIcu({ hr: 100, sbp: 85, spo2: 85, rr: 22, temp: 37, gcs_e: 4, gcs_v: 5, gcs_m: 6 });
    expect(e.level).toBe('Critical');
    expect(e.reasons.length).toBeGreaterThan(0);
  });
  it('healthy row -> Stable', () => {
    const e = evaluateIcu({ hr: 78, sbp: 120, spo2: 98, rr: 16, temp: 36.8, gcs_e: 4, gcs_v: 5, gcs_m: 6 });
    expect(e.level).toBe('Stable');
  });
});
