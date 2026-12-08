// services/supabase/mappers/settingsMapper.js
// hospital_settings row <-> hospitalInfo (UI shape). Pure; extracted verbatim from App.jsx (Phase 4).
import { DEPARTMENTS } from '../../../shared/constants/departments';

// DB row -> hospitalInfo
export const mapSettingsRowToHospitalInfo = (data) => ({
    name: data.name || '',
    hospitalCode: data.hospital_code || '',   // read-only: always the code currently stored in the DB (never the stale login-time copy)
    address: data.address || '',
    doctorName: data.doctor_name || '',
    contact: data.contact || '',
    email: data.email || '',
    doctorSign: data.doctor_sign || '',
    logoLeft: data.logo_left || '',
    logoRight: data.logo_right || '',
    backgroundImage: data.background_image || '',
    wards: data.wards || [],
    assignmentMode: data.assignment_mode || "Automatic",
    oddEvenEnabled: data.odd_even_enabled || false,
    rolePasswords: data.role_passwords || {},
    roleUsers: (data.role_passwords || {}).__users || {},
    labMode: (data.role_passwords || {}).__labConfig?.labMode || 'SEPARATE',
    externalLabName: (data.role_passwords || {}).__labConfig?.externalLabName || '',
    externalLabPhone: (data.role_passwords || {}).__labConfig?.externalLabPhone || '',
    externalLabs: (data.role_passwords || {}).__labConfig?.externalLabs || [],
    pharmacyType: (data.role_passwords || {}).__labConfig?.pharmacyType || 'GOVT',
    indoorBillRequired: (data.role_passwords || {}).__labConfig?.indoorBillRequired !== false,
    labs: data.labs || [],


    departments: (() => {
      const saved = (data.departments && data.departments.length) ? data.departments : [];
      const savedNames = saved.map(d => d.name);
      const missing = DEPARTMENTS.filter(name => !savedNames.includes(name))
          .map(name => ({ name, active: false, doctorName: '', doctorSign: '' }));
      return saved.length ? [...saved, ...missing] : DEPARTMENTS.map(name => ({ name, active: false, doctorName: '', doctorSign: '' }));
    })(),

  });

// hospitalInfo -> DB row. mergedPw = rolePasswords with __users and __labConfig already merged in.
export const buildSettingsRow = (hospitalInfo, hospitalId, mergedPw) => ({
      role_passwords: mergedPw,
      labs: hospitalInfo.labs || [],
      hospital_id: hospitalId,
      name: hospitalInfo.name,
      address: hospitalInfo.address,
      doctor_name: hospitalInfo.doctorName,
      contact: hospitalInfo.contact,
      email: hospitalInfo.email,
      doctor_sign: hospitalInfo.doctorSign,
      logo_left: hospitalInfo.logoLeft,
      logo_right: hospitalInfo.logoRight,
      background_image: hospitalInfo.backgroundImage,
      wards: hospitalInfo.wards,
      departments: hospitalInfo.departments,
      assignment_mode: hospitalInfo.assignmentMode,
      odd_even_enabled: hospitalInfo.oddEvenEnabled,
    });
