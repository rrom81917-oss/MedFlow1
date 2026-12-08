import { describe, it, expect } from 'vitest';
import { normalizeQueueTab, matchesQueueTab, ageSexLabel, topAlertSeverity } from '../doctorQueue';

describe('doctorQueue', () => {
  it("'All' (old default) and unknown values land on the OPD tab", () => {
    expect(normalizeQueueTab('All')).toBe('OPD');
    expect(normalizeQueueTab('Reference')).toBe('Reference');
    expect(normalizeQueueTab('TeCHO')).toBe('TeCHO');
  });
  it('OPD tab = not emergency; Emergency tab = emergency only', () => {
    expect(matchesQueueTab({ visitType: 'OPD' }, 'OPD')).toBe(true);
    expect(matchesQueueTab({ visitType: 'Emergency' }, 'OPD')).toBe(false);
    expect(matchesQueueTab({ visitType: 'Emergency' }, 'Emergency')).toBe(true);
    expect(matchesQueueTab({ visitType: 'OPD' }, 'TeCHO')).toBe(true);
  });
  it('age/sex label', () => {
    expect(ageSexLabel({ age: 32, gender: 'Female' })).toBe('32/F');
    expect(ageSexLabel({ age: '40y', gender: 'male' })).toBe('40y/M');
    expect(ageSexLabel({})).toBe('');
  });
  it('top alert severity', () => {
    expect(topAlertSeverity([])).toBeNull();
    expect(topAlertSeverity([{ severity: 'INFO' }, { severity: 'MEDIUM' }])).toBe('MEDIUM');
    expect(topAlertSeverity([{ severity: 'MEDIUM' }, { severity: 'HIGH' }])).toBe('HIGH');
  });
});
