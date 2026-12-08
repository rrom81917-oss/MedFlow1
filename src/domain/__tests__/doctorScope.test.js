import { describe, it, expect } from 'vitest';
import { getDoctorListForDept, getPatientDoctor, getLoggedDoctor, canDoctorSee } from '../departments';

const h = {
  doctorName: 'Dr Default', doctorSign: 'sig-def',
  departments: [
    { name: 'Medicine', doctors: [{ name: 'Dr A', sign: 'sA', regNo: 'R1', pin: '1' }, { name: 'Dr B' }] },
    { name: 'ENT', doctorName: 'Dr Ear', doctorPin: '9', doctorSign: 'sE' },
  ],
};

describe('getDoctorListForDept', () => {
  it('new list, legacy single doctor, unknown department', () => {
    expect(getDoctorListForDept(h, 'Medicine').map(d => d.name)).toEqual(['Dr A', 'Dr B']);
    expect(getDoctorListForDept(h, 'ENT')).toEqual([{ name: 'Dr Ear', pin: '9' }]);
    expect(getDoctorListForDept(h, 'Nope')).toEqual([]);
    expect(getDoctorListForDept({}, 'Medicine')).toEqual([]);
  });
});

describe('getPatientDoctor', () => {
  it('uses the assigned doctor with sign/regNo from the department list', () => {
    expect(getPatientDoctor(h, { department: 'Medicine', assignedDoctor: 'Dr A' })).toEqual({ name: 'Dr A', sign: 'sA', regNo: 'R1' });
  });
  it('IPD department/doctor wins over OPD ones', () => {
    expect(getPatientDoctor(h, { department: 'ENT', ipdDepartment: 'Medicine', ipdDoctorName: 'Dr B', assignedDoctor: 'Dr Ear' }).name).toBe('Dr B');
  });
  it('falls back to the department doctor (with its sign), then the hospital doctor', () => {
    expect(getPatientDoctor(h, { department: 'ENT' })).toMatchObject({ name: 'Dr Ear', sign: 'sE' });
    expect(getPatientDoctor(h, { department: 'Unknown' })).toMatchObject({ name: 'Dr Default', sign: 'sig-def' });
  });
});

describe('getLoggedDoctor / canDoctorSee', () => {
  it('only doctor roles have a logged doctor', () => {
    expect(getLoggedDoctor({ role: 'doctor', doctorName: 'Dr A' })).toBe('Dr A');
    expect(getLoggedDoctor({ role: 'ipd_doctor', doctorName: 'Dr B' })).toBe('Dr B');
    expect(getLoggedDoctor({ role: 'lab', doctorName: 'Dr A' })).toBeNull();
    expect(getLoggedDoctor(null)).toBeNull();
  });
  it('non-doctors see everyone', () => { expect(canDoctorSee(h, null, { assignedDoctor: 'X' })).toBe(true); });
  it('doctor sees assigned / IPD / treating-by-department patients', () => {
    expect(canDoctorSee(h, 'Dr A', { assignedDoctor: 'Dr A' })).toBe(true);
    expect(canDoctorSee(h, 'Dr B', { ipdDoctorName: 'Dr B' })).toBe(true);
    expect(canDoctorSee(h, 'Dr Ear', { department: 'ENT' })).toBe(true);
    expect(canDoctorSee(h, 'Dr A', { assignedDoctor: 'Dr B' })).toBe(false);
  });
  it('doctor sees patients referred to them by name or via their department', () => {
    expect(canDoctorSee(h, 'Dr A', { assignedDoctor: 'Dr B', referrals: [{ toDoctor: 'Dr A' }] })).toBe(true);
    expect(canDoctorSee(h, 'Dr A', { assignedDoctor: 'Dr B', referrals: [{ toDept: 'Medicine' }] })).toBe(true);
    expect(canDoctorSee(h, 'Dr A', { assignedDoctor: 'Dr B', referrals: [{ toDoctor: 'Dr B' }] })).toBe(false);
  });
});
