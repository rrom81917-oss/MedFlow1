import { describe, it, expect } from 'vitest';
import { computeWardStats, getActiveDepartmentNames } from '../wards';
import { DEPARTMENTS } from '../../shared/constants/departments';

describe('computeWardStats', () => {
  it('counts IPD patients per ward and never goes below 0 available', () => {
    const wards = [{ name: 'A', capacity: 2 }, { name: 'B', capacity: 5 }];
    const patients = [
      { status: 'IPD', ward: 'A' }, { status: 'IPD', ward: 'A' }, { status: 'IPD', ward: 'A' },
      { status: 'IPD', ward: 'B' }, { status: 'Discharged', ward: 'B' }, { status: 'Doctor', ward: 'B' },
    ];
    expect(computeWardStats(wards, patients)).toEqual([
      { name: 'A', capacity: 2, occupied: 3, available: 0 },
      { name: 'B', capacity: 5, occupied: 1, available: 4 },
    ]);
  });
  it('handles missing wards', () => { expect(computeWardStats(undefined, [])).toEqual([]); });
});

describe('getActiveDepartmentNames', () => {
  it('returns only active departments when any is active', () => {
    expect(getActiveDepartmentNames([{ name: 'X', active: true }, { name: 'Y', active: false }])).toEqual(['X']);
  });
  it('falls back to every standard department when none is active or none saved', () => {
    expect(getActiveDepartmentNames([{ name: 'X', active: false }])).toBe(DEPARTMENTS);
    expect(getActiveDepartmentNames(undefined)).toBe(DEPARTMENTS);
  });
});
