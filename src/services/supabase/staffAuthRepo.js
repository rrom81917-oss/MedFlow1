// services/supabase/staffAuthRepo.js - Step 1 of the login: Hospital ID -> hospital, plus the lab list the shell needs after login.
// Users / passwords / PINs live in app_users and are handled by appUsersRepo.js (RPCs only).
import { supabase } from '../../lib/supabaseClient';

// Hospital ID -> { id, name, code } or null. Runs in the database (resolve_hospital RPC): exact match on hospital code, then
// hospitals.code / name / id. The browser cannot read hospitals / hospital_settings before login.
export const resolveHospitalByCode = async (code) => {
  const c = (code || '').trim();
  if (!c) return null;
  const { data, error } = await supabase.rpc('resolve_hospital', { p_code: c });
  if (error) throw error;
  return data || null;
};

// Lab list (category per lab) - only used to preselect the lab category for lab users. Called after login (own hospital only, RLS).
export const fetchLoginSettings = (hospitalId) =>
  supabase.from('hospital_settings').select('labs').eq('hospital_id', hospitalId).maybeSingle();
