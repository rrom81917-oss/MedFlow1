// services/supabase/appUsersRepo.js - unified users (app_users): login, first-time activation, credential provisioning.
// Everything goes through SECURITY DEFINER RPCs (supabase/migrations/20261207_app_users_auth.sql); the browser never reads
// app_users or password hashes. RPCs return { ok, error, message, ... }; a transport failure becomes { ok:false, error:'NETWORK' }.
import { supabase } from '../../lib/supabaseClient';

const call = async (fn, args) => {
  try {
    const { data, error } = await supabase.rpc(fn, args);
    if (error) return { ok: false, error: 'NETWORK', message: error.message || 'Network error. Please try again.' };
    return data || { ok: false, error: 'EMPTY', message: 'Empty response from server.' };
  } catch (e) {
    return { ok: false, error: 'NETWORK', message: e?.message || 'Network error. Please try again.' };
  }
};

// Global User ID availability (case-insensitive, every hospital / role). Throws on transport error so callers can show "try again".
export const checkUserIdAvailable = async (userId) => {
  const { data, error } = await supabase.rpc('check_user_id_available', { p_user_id: userId });
  if (error) throw error;
  return data === true;
};

// facilityId set -> hospital staff / facility admin of that hospital;  facilityId null -> THO / CDHO / RDD.
export const verifyUserLogin = ({ facilityId = null, userId, password }) =>
  call('verify_user_login', { p_facility_id: facilityId, p_user_id: userId, p_password: password });

export const activateUserWithPin = ({ facilityId, tempUserId, tempPin, newUserId, password }) =>
  call('activate_user_with_pin', {
    p_facility_id: facilityId, p_temp_user_id: tempUserId, p_temp_pin: tempPin, p_new_user_id: newUserId, p_password: password,
  });

// role: FACILITY_ADMIN | DOCTOR | RECEPTION | NURSING | LAB | PHARMACY | EMERGENCY. Hierarchy is enforced in the database.
export const issueTempCredentials = ({ token, tempUserId, role, facilityId, name, roleKey }) =>
  call('issue_temp_credentials', {
    p_token: token, p_temp_user_id: tempUserId, p_role: role, p_facility_id: facilityId, p_name: name || null, p_role_key: roleKey || null,
  });

export const listManagedUsers = (token) => call('list_managed_users', { p_token: token });

export const resetTempPin = (token, targetId) => call('reset_temp_pin', { p_token: token, p_target_id: targetId });

// action: 'disable' | 'enable' | 'delete'
export const manageUserStatus = (token, targetId, action) =>
  call('manage_user_status', { p_token: token, p_target_id: targetId, p_action: action });

// RDD only (checked in the database): creates hospitals + hospital_settings rows and generates the hospital code.
export const createFacility = ({ token, name, type, taluka, district }) =>
  call('create_facility', { p_token: token, p_name: name, p_type: type, p_taluka: taluka, p_district: district });

export const logoutSession = async (token) => {
  if (!token) return;
  try {
    await supabase.rpc('logout_session', { p_token: token });
  } catch {
    /* best effort */
  }
};
