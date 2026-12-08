import { describe, it, expect, vi, afterEach } from 'vitest';
import { getDeptInfo, getTreatingDoctor } from '../departments';
import { doctorOnDutyNowAnyType } from '../dutyRoster';

afterEach(() => vi.useRealTimers());
const base = { doctorName: 'Dr Default', doctorSign: 'sig-default' };

describe('getDeptInfo', () => {
  it('falls back to the hospital doctor for unknown departments or empty doctor lists', () => {
    expect(getDeptInfo({ ...base, departments: [] }, 'Medicine')).toEqual(base);
    expect(getDeptInfo({ ...base, departments: [{ name: 'Medicine' }] }, 'Medicine')).toEqual(base);
  });
  it('uses the legacy single doctorName/doctorSign of a department', () => {
    const h = { ...base, departments: [{ name: 'ENT', doctorName: 'Dr Ear', doctorSign: 's' }] };
    expect(getDeptInfo(h, 'ENT')).toMatchObject({ doctorName: 'Dr Ear', doctorSign: 's', allDoctors: [{ name: 'Dr Ear', sign: 's' }] });
  });
  it('prefers the doctor currently on duty, else the first listed', () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date(2026, 0, 5, 10, 0)); // Monday 10:00
    const doctors = [
      { name: 'Night', sign: 'n', dutySlots: [{ day: 'All', type: 'Both', start: '20:00', end: '23:00' }] },
      { name: 'Day', sign: 'd', dutySlots: [{ day: 'All', type: 'Both', start: '09:00', end: '14:00' }] },
    ];
    expect(getDeptInfo({ ...base, departments: [{ name: 'Medicine', doctors }] }, 'Medicine').doctorName).toBe('Day');
    vi.setSystemTime(new Date(2026, 0, 5, 15, 0));
    expect(getDeptInfo({ ...base, departments: [{ name: 'Medicine', doctors }] }, 'Medicine').doctorName).toBe('Night'); // none on duty -> first
  });
});

describe('getTreatingDoctor', () => {
  const h = { ...base, departments: [{ name: 'ENT', doctorName: 'Dr Ear' }] };
  it('IPD doctor > assigned doctor > department doctor > hospital doctor', () => {
    expect(getTreatingDoctor(h, { ipdDoctorName: 'I', assignedDoctor: 'A', department: 'ENT' })).toBe('I');
    expect(getTreatingDoctor(h, { assignedDoctor: 'A', department: 'ENT' })).toBe('A');
    expect(getTreatingDoctor(h, { department: 'ENT' })).toBe('Dr Ear');
    expect(getTreatingDoctor(h, { department: 'Unknown' })).toBe('Dr Default');
  });
});

describe('doctorOnDutyNowAnyType', () => {
  it('matches today or "All", within time range, ignoring duty type', () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date(2026, 0, 5, 10, 0)); // Monday
    expect(doctorOnDutyNowAnyType({ dutySlots: [{ day: 'Monday', type: 'IPD', start: '09:00', end: '11:00' }] })).toBe(true);
    expect(doctorOnDutyNowAnyType({ dutySlots: [{ day: 'Tuesday', type: 'OPD', start: '09:00', end: '11:00' }] })).toBe(false);
    expect(doctorOnDutyNowAnyType({})).toBe(true); // no restrictions
  });
});
