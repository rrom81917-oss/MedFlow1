import { describe, it, expect } from 'vitest';
import { mapSettingsRowToHospitalInfo, buildSettingsRow } from '../mappers/settingsMapper';
import { DEPARTMENTS } from '../../../shared/constants/departments';
import { DEFAULT_HOSPITAL_INFO } from '../../../shared/constants/hospitalDefaults';

describe('mapSettingsRowToHospitalInfo', () => {
  it('maps columns and unpacks __users / __labConfig from role_passwords', () => {
    const info = mapSettingsRowToHospitalInfo({
      name: 'CHC', doctor_name: 'Dr X', wards: ['A'],
      role_passwords: { reception: 'h', __users: { nursing: [{ userId: 'n1' }] }, __labConfig: { labMode: 'EXTERNAL', externalLabName: 'Lab', pharmacyType: 'PRIVATE', indoorBillRequired: false } },
    });
    expect(info.name).toBe('CHC');
    expect(info.doctorName).toBe('Dr X');
    expect(info.wards).toEqual(['A']);
    expect(info.roleUsers).toEqual({ nursing: [{ userId: 'n1' }] });
    expect(info.labMode).toBe('EXTERNAL');
    expect(info.pharmacyType).toBe('PRIVATE');
    expect(info.indoorBillRequired).toBe(false);
  });
  it('applies defaults for an empty row', () => {
    const info = mapSettingsRowToHospitalInfo({});
    expect(info.assignmentMode).toBe('Automatic');
    expect(info.labMode).toBe('SEPARATE');
    expect(info.pharmacyType).toBe('GOVT');
    expect(info.indoorBillRequired).toBe(true);
    expect(info.oddEvenEnabled).toBe(false);
    expect(info.wards).toEqual([]);
  });
  it('fills in every standard department as inactive when none saved', () => {
    const info = mapSettingsRowToHospitalInfo({});
    expect(info.departments.map(d => d.name)).toEqual(DEPARTMENTS);
    expect(info.departments.every(d => d.active === false)).toBe(true);
  });
  it('keeps saved departments and appends missing ones', () => {
    const saved = [{ name: DEPARTMENTS[0], active: true, doctorName: 'Dr A', doctorSign: '' }];
    const info = mapSettingsRowToHospitalInfo({ departments: saved });
    expect(info.departments[0]).toEqual(saved[0]);
    expect(info.departments.length).toBe(DEPARTMENTS.length);
  });
});

describe('buildSettingsRow', () => {
  it('maps hospitalInfo to DB columns and injects hospital_id + merged passwords', () => {
    const row = buildSettingsRow({ ...DEFAULT_HOSPITAL_INFO, name: 'N', doctorName: 'D', oddEvenEnabled: true, labs: [1] }, 'H1', { x: 1 });
    expect(row).toMatchObject({ hospital_id: 'H1', name: 'N', doctor_name: 'D', odd_even_enabled: true, labs: [1], role_passwords: { x: 1 } });
    expect(Object.keys(row)).toEqual(expect.arrayContaining(['wards', 'departments', 'assignment_mode', 'logo_left', 'logo_right', 'background_image']));
  });
  it('round-trips the plain fields', () => {
    const info = { ...DEFAULT_HOSPITAL_INFO, name: 'Z', address: 'A', contact: 'C', email: 'E', wards: ['W'] };
    const back = mapSettingsRowToHospitalInfo(buildSettingsRow(info, 'H', { ...info.rolePasswords, __users: {}, __labConfig: {} }));
    for (const k of ['name', 'address', 'contact', 'email', 'wards', 'assignmentMode', 'oddEvenEnabled']) expect(back[k]).toEqual(info[k]);
  });
});
