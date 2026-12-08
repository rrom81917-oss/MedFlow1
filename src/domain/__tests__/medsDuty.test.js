import { describe, it, expect, vi, afterEach } from 'vitest';
import { getMedProgress, autoQueueDayMeds } from '../medications';
import { doctorOnDutyNow } from '../dutyRoster';
import { resolveDutyDoctor } from '../departments';

afterEach(() => vi.useRealTimers());

describe('getMedProgress', () => {
  it('uses totalDays when present, else parses the duration; day defaults to 1', () => {
    expect(getMedProgress({ totalDays: 7, dayNo: 3 })).toEqual({ dayNo: 3, total: 7 });
    expect(getMedProgress({ duration: '5 days' })).toEqual({ dayNo: 1, total: 5 });
    expect(getMedProgress({})).toEqual({ dayNo: 1, total: null });
  });
});

describe('autoQueueDayMeds', () => {
  const days = [
    { id: 'd1', label: 'Day 1', meds: [{ id: 'a', name: 'Old', requested: false }] },
    { id: 'd2', label: 'Day 2', meds: [{ id: 'b', name: 'Inj X', dosage: '1g', duration: '3 days', requested: false }, { id: 'c', name: 'Done', requested: true }] },
  ];
  it('queues a pharmacy request only for un-requested meds of the LAST day and marks them requested', () => {
    const { days: out, requests } = autoQueueDayMeds(days, []);
    expect(requests.length).toBe(1);
    expect(requests[0]).toMatchObject({ drugName: 'Inj X', status: 'Pending', auto: true, dayId: 'd2', medId: 'b' });
    expect(requests[0].name).toContain('Inj X');
    expect(requests[0].name).toContain('Day 2: day 1/3');
    expect(out[1].meds[0].requested).toBe(true);
    expect(out[0].meds[0].requested).toBe(false);          // earlier day untouched
  });
  it('is idempotent and keeps existing requests', () => {
    const first = autoQueueDayMeds(days, [{ id: 'old' }]);
    const second = autoQueueDayMeds(first.days, first.requests);
    expect(first.requests.length).toBe(2);
    expect(second.requests.length).toBe(2);
  });
});

describe('doctorOnDutyNow', () => {
  it('matches day, visit type (Both matches any) and time', () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date(2026, 0, 5, 10, 0)); // Monday 10:00
    const slot = (o) => ({ dutySlots: [{ day: 'Monday', type: 'OPD', start: '09:00', end: '11:00', ...o }] });
    expect(doctorOnDutyNow(slot({}), 'OPD')).toBe(true);
    expect(doctorOnDutyNow(slot({}), 'IPD')).toBe(false);
    expect(doctorOnDutyNow(slot({ type: 'Both' }), 'IPD')).toBe(true);
    expect(doctorOnDutyNow(slot({ day: 'Tuesday' }), 'OPD')).toBe(false);
    expect(doctorOnDutyNow(slot({ start: '12:00', end: '14:00' }), 'OPD')).toBe(false);
  });
});

describe('resolveDutyDoctor', () => {
  const doctors = [
    { name: 'Dr Night', sign: 'n', dutySlots: [{ day: 'All', type: 'Both', start: '20:00', end: '23:00' }] },
    { name: 'Dr Day1', sign: 'd1', dutySlots: [{ day: 'All', type: 'Both', start: '09:00', end: '14:00' }] },
    { name: 'Dr Day2', sign: 'd2', dutySlots: [{ day: 'All', type: 'Both', start: '09:00', end: '14:00' }] },
  ];
  const hosp = (extra = {}) => ({ doctorName: 'Dr Default', doctorSign: 'sd', departments: [{ name: 'Medicine', doctors }], ...extra });
  it('falls back to the hospital doctor for unknown department / empty list', () => {
    expect(resolveDutyDoctor(hosp(), [], 'Nope')).toEqual({ doctorName: 'Dr Default', doctorSign: 'sd' });
  });
  it('picks the first doctor on duty now, else the first listed', () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date(2026, 0, 5, 10, 0));
    expect(resolveDutyDoctor(hosp(), [], 'Medicine').doctorName).toBe('Dr Day1');
    vi.setSystemTime(new Date(2026, 0, 5, 16, 0));
    expect(resolveDutyDoctor(hosp(), [], 'Medicine').doctorName).toBe('Dr Night');
  });
  it('odd-even load balancing: gives the next patient to the on-duty doctor with the fewest active patients', () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date(2026, 0, 5, 10, 0));
    const patients = [{ assignedDoctor: 'Dr Day1', status: 'Doctor' }, { assignedDoctor: 'Dr Day1', status: 'Nursing' }, { assignedDoctor: 'Dr Day2', status: 'Doctor' }, { assignedDoctor: 'Dr Day2', status: 'Discharged' }];
    expect(resolveDutyDoctor(hosp({ oddEvenEnabled: true }), patients, 'Medicine').doctorName).toBe('Dr Day2');
    expect(resolveDutyDoctor(hosp({ oddEvenEnabled: false }), patients, 'Medicine').doctorName).toBe('Dr Day1');
  });
});
