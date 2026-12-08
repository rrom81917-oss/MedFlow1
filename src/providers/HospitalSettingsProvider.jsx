// providers/HospitalSettingsProvider.jsx
// Owns hospitalInfo (name, wards, departments, duty rosters, role users/passwords, lab/pharmacy config),
// loads it from Supabase per hospital, saves it, and auto-saves admin edits (1.5s debounce).
// Depends on AuthProvider (needs currentRole).
import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { useAuth } from './AuthProvider';
import { fetchSettingsRow, upsertSettingsRow } from '../services/supabase/settingsRepo';
import { mapSettingsRowToHospitalInfo, buildSettingsRow } from '../services/supabase/mappers/settingsMapper';
import { DEFAULT_HOSPITAL_INFO } from '../shared/constants/hospitalDefaults';
import { sha256 } from '../shared/utils/sha256';
import {
  getDeptInfo as findDeptInfo, getTreatingDoctor as findTreatingDoctor, getDoctorListForDept as findDoctorListForDept,
  getPatientDoctor as findPatientDoctor, getLoggedDoctor, canDoctorSee,
} from '../domain/departments';
import { getActiveDepartmentNames } from '../domain/wards';
import { doctorOnDutyNow } from '../domain/dutyRoster';
import { showToast } from '../shared/ui/toast';

const HospitalSettingsContext = createContext(null);

export function HospitalSettingsProvider({ children }) {
  const { currentRole } = useAuth();
  const [settingsLoaded, setSettingsLoaded] = useState(false);
  const [hospitalInfo, setHospitalInfo] = useState(DEFAULT_HOSPITAL_INFO);
  const settingsSigRef = useRef('');
  const settingsRowMissingRef = useRef(false);

  const updateHospitalInfo = (field, value) => {
    setHospitalInfo(prev => ({ ...prev, [field]: value }));
  };

  const setRoleUsers = (key, list) => {
    setHospitalInfo(prev => ({ ...prev, roleUsers: { ...(prev.roleUsers || {}), [key]: list } }));
  };

  // Load settings from Supabase (page load / hospital change)
  useEffect(() => {
    if (!currentRole?.hospitalId) return;
    fetchSettingsRow(currentRole.hospitalId).then(({ data }) => {
      setSettingsLoaded(true);
      settingsRowMissingRef.current = !data;
      if (data) setHospitalInfo(mapSettingsRowToHospitalInfo(data));
    });
  }, [currentRole?.hospitalId]);

  const saveHospitalSettings = async (silent = false) => {
    if (!currentRole?.hospitalId) { if (!silent) showToast('Hospital not identified yet.'); return false; }
    const mergedPw = { ...(hospitalInfo.rolePasswords || {}) };
    const finalUsers = {};
    let hadDrafts = false;
    for (const [k, list] of Object.entries(hospitalInfo.roleUsers || {})) {
      finalUsers[k] = [];
      for (const u of list) {
        if (!(u.userId || '').trim() && !(u.name || '').trim() && !(u.draft || '').trim()) continue;
        if (!(u.userId || '').trim()) { if (!silent) showToast('One of the users has an empty User ID.'); return false; }
        let passHash = u.passHash;
        if (u.draft && u.draft.trim()) { passHash = await sha256(u.draft.trim()); hadDrafts = true; }
        if (!passHash) { if (!silent) showToast(`Please enter a password for user "${u.userId}".`); return false; }
        finalUsers[k].push({ id: u.id, name: (u.name || '').trim() || u.userId.trim(), userId: u.userId.trim(), passHash });
      }
    }
    mergedPw.__users = finalUsers;
    mergedPw.__labConfig = {
      labMode: hospitalInfo.labMode || 'SEPARATE',
      externalLabName: hospitalInfo.externalLabName || '',
      externalLabPhone: hospitalInfo.externalLabPhone || '',
      externalLabs: hospitalInfo.externalLabs || [],
      pharmacyType: hospitalInfo.pharmacyType || 'GOVT',
      indoorBillRequired: hospitalInfo.indoorBillRequired !== false,
    };
    const { error } = await upsertSettingsRow(buildSettingsRow(hospitalInfo, currentRole.hospitalId, mergedPw));
    if (error) {
      console.error('Settings save error:', error);
      if (!silent) showToast('Could not save settings: ' + error.message);
      return false;
    }
    settingsRowMissingRef.current = false;
    if (!silent || hadDrafts) {
      setHospitalInfo(prev => ({ ...prev, rolePasswords: mergedPw, roleUsers: finalUsers }));
    }
    if (!silent) showToast('Settings saved successfully.');
    return true;
  };

  // --- Admin settings AUTO-SAVE (survives refresh) ---
  useEffect(() => { settingsSigRef.current = ''; }, [currentRole?.hospitalId]);
  useEffect(() => {
    if (currentRole?.role !== 'admin' || !settingsLoaded) return;
    const sig = JSON.stringify(hospitalInfo);
    if (!settingsSigRef.current) { settingsSigRef.current = sig; return; } // baseline = DB mathi loaded
    if (sig === settingsSigRef.current) return;
    if (settingsRowMissingRef.current) return; // DB load fail thayu hoy to default thi overwrite na karvu
    const t = setTimeout(() => { saveHospitalSettings(true); }, 1500);
    return () => clearTimeout(t);
  }, [hospitalInfo, settingsLoaded, currentRole?.role]);

  // Derived selectors, bound to the current hospitalInfo (pure logic lives in domain/departments.js)
  const getDeptInfo = (deptName) => findDeptInfo(hospitalInfo, deptName);
  const getTreatingDoctor = (patient) => findTreatingDoctor(hospitalInfo, patient);

  const getDoctorListForDept = (deptName) => findDoctorListForDept(hospitalInfo, deptName);
  const getPatientDoctor = (patient) => findPatientDoctor(hospitalInfo, patient);
  const activeDepartmentNames = getActiveDepartmentNames(hospitalInfo.departments);
  // Doctor-role scoping: a logged-in doctor only sees their own patients (see domain/departments.js)
  const loggedDoctor = getLoggedDoctor(currentRole);
  const doctorCanSee = (patient) => canDoctorSee(hospitalInfo, loggedDoctor, patient);

  const value = {
    hospitalInfo, setHospitalInfo, updateHospitalInfo, setRoleUsers,
    settingsLoaded, setSettingsLoaded, saveHospitalSettings,
    getDeptInfo, getTreatingDoctor, getDoctorListForDept, getPatientDoctor,
    activeDepartmentNames, loggedDoctor, doctorCanSee, doctorOnDutyNow,
  };
  return <HospitalSettingsContext.Provider value={value}>{children}</HospitalSettingsContext.Provider>;
}

export function useHospitalSettings() {
  const ctx = useContext(HospitalSettingsContext);
  if (!ctx) throw new Error('useHospitalSettings must be used inside <HospitalSettingsProvider>');
  return ctx;
}
