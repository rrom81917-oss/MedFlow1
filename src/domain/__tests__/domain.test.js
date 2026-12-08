import { describe, it, expect, vi, afterEach } from 'vitest';
import { parseDurationDays } from '../medications';
import { normalizeExpiry } from '../inventory';
import { normDrug, invUnitPrice } from '../pharmacyPricing';
import { splitLabResults, getBilledTestNames } from '../labTests';
import { splitHistory, buildSymptomsLine } from '../history';
import { getBilling, isIndoorPatient } from '../billing';
import { getDoctorDutySlots, isTimeInRange } from '../dutyRoster';
import { matchesSearch, getLatestVitals, getMedGivenStats, getPendingPharmacyMeds, getNoteType } from '../patientAccess';

afterEach(() => vi.useRealTimers());

describe('parseDurationDays', () => {
  it('handles empty, stat/sos, days, weeks, months', () => {
    expect(parseDurationDays('')).toBeNull();
    expect(parseDurationDays('stat')).toBe(1);
    expect(parseDurationDays('5 days')).toBe(5);
    expect(parseDurationDays('2 weeks')).toBe(14);
    expect(parseDurationDays('1 month')).toBe(30);
    expect(parseDurationDays('3')).toBe(3);
  });
});

describe('normalizeExpiry', () => {
  it('normalizes the three accepted formats and rejects junk', () => {
    expect(normalizeExpiry('2027-03-15')).toBe('2027-03-15');
    expect(normalizeExpiry('02/2027')).toBe('2027-02-28');
    expect(normalizeExpiry('15-03-2027')).toBe('2027-03-15');
    expect(normalizeExpiry('garbage')).toBe('');
    expect(normalizeExpiry(null)).toBe('');
  });
});

describe('pharmacy pricing', () => {
  it('normDrug strips dosage-form prefixes', () => {
    expect(normDrug('Tab. Paracetamol 500mg')).toBe(normDrug('paracetamol 500mg'));
  });
  it('invUnitPrice divides by pack size', () => {
    expect(invUnitPrice({ price: 100, price_per: 10 })).toBe(10);
    expect(invUnitPrice({ price: 0 })).toBe(0);
    expect(invUnitPrice(null)).toBe(0);
  });
});

describe('lab helpers', () => {
  it('splitLabResults keeps history + latest', () => {
    expect(splitLabResults('')).toEqual({ previous: [], current: '' });
    expect(splitLabResults('a; b; c')).toEqual({ previous: ['a', 'b'], current: 'c' });
  });
  it('getBilledTestNames ignores closed bills', () => {
    const p = { labBills: [{ closed: true, items: [{ name: 'CBC' }] }, { items: [{ name: 'LFT' }] }] };
    expect(getBilledTestNames(p)).toEqual(['LFT']);
  });
});

describe('history helpers', () => {
  it('splitHistory splits on semicolons', () => {
    expect(splitHistory('a ; b;; c')).toEqual(['a', 'b', 'c']);
    expect(splitHistory(null)).toEqual([]);
  });
  it('buildSymptomsLine appends durations when present', () => {
    const list = [{ id: 's1', name: 'Fever' }, { id: 's2', name: 'Cough' }];
    expect(buildSymptomsLine(list, { s1: { num: 3, unit: 'days' } })).toBe('Fever (3 days), Cough');
  });
});

describe('billing helpers', () => {
  it('getBilling fills defaults and keeps overrides', () => {
    expect(getBilling({})).toEqual({ items: [], payments: [], discount: 0, cleared: false });
    expect(getBilling({ billing: { discount: 50 } }).discount).toBe(50);
  });
  it('isIndoorPatient', () => {
    expect(isIndoorPatient({ admittedAt: 1 })).toBe(true);
    expect(isIndoorPatient({ status: 'IPD' })).toBe(true);
    expect(isIndoorPatient({ status: 'Doctor' })).toBe(false);
  });
});

describe('duty roster', () => {
  it('converts legacy single-day format into slots', () => {
    const slots = getDoctorDutySlots({ days: ['Monday'], dutyType: 'OPD', startTime: '09:00', endTime: '14:00' });
    expect(slots).toEqual([{ day: 'Monday', type: 'OPD', start: '09:00', end: '14:00' }]);
    expect(getDoctorDutySlots({})).toEqual([{ day: 'All', type: 'Both', start: '', end: '' }]);
  });
  it('isTimeInRange handles normal and overnight ranges', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 0, 5, 10, 0));
    expect(isTimeInRange('09:00', '14:00')).toBe(true);
    expect(isTimeInRange('20:00', '08:00')).toBe(false);
    vi.setSystemTime(new Date(2026, 0, 5, 23, 0));
    expect(isTimeInRange('20:00', '08:00')).toBe(true);
    expect(isTimeInRange('', '')).toBe(true);
  });
});

describe('patient access helpers', () => {
  it('matchesSearch by name or UHID, case-insensitive', () => {
    const p = { name: 'Ramesh Chaudhary', uhid: 'EHR100001' };
    expect(matchesSearch(p, 'ramesh')).toBe(true);
    expect(matchesSearch(p, 'ehr1000')).toBe(true);
    expect(matchesSearch(p, 'zzz')).toBe(false);
    expect(matchesSearch(p, '  ')).toBe(true);
  });
  it('getLatestVitals prefers latest IPD log, falls back to admission vitals', () => {
    const p = { vitals: { bp: '120/80' }, dailyOrders: [{ vitalsLog: [{ bp: '110/70' }] }, { vitalsLog: [] }] };
    expect(getLatestVitals(p)).toEqual({ bp: '110/70' });
    expect(getLatestVitals({ vitals: { bp: 'x' } })).toEqual({ bp: 'x' });
  });
  it('getMedGivenStats counts given vs pending', () => {
    const p = { dailyOrders: [{ meds: [{ given: true }, { given: false }] }, { meds: [{ given: true }] }] };
    expect(getMedGivenStats(p)).toEqual({ total: 3, given: 2, pending: 1 });
  });
  it('getPendingPharmacyMeds: IPD uses discharge meds, OPD uses prescriptions', () => {
    expect(getPendingPharmacyMeds({ admittedAt: 1, dischargeMeds: ['a'], prescriptions: ['b'] })).toEqual(['a']);
    expect(getPendingPharmacyMeds({ prescriptions: ['b'] })).toEqual(['b']);
  });
  it('getNoteType', () => {
    expect(getNoteType({ deliveryDetails: { noteType: 'x' } })).toBe('x');
    expect(getNoteType({ deliveryDetails: { modeOfDelivery: 'LSCS' } })).toBe('delivery');
    expect(getNoteType({})).toBe('none');
  });
});
