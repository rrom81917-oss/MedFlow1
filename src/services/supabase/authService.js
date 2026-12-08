// services/supabase/authService.js - Supabase Auth + hospital/profile lookups.
import { supabase } from '../../lib/supabaseClient';

export const signInWithPassword = (email, password) =>
  supabase.auth.signInWithPassword({ email, password });

export const signOut = () => supabase.auth.signOut();

export const fetchProfile = (userId) =>
  supabase.from('profiles').select('full_name, hospital_id').eq('id', userId).maybeSingle();

export const fetchProfileWithHospital = (userId) =>
  supabase.from('profiles').select('role, full_name, hospital_id, hospitals(name)').eq('id', userId).single();

// Hospital login lookup (code -> name -> id) runs in the database. Returns { id, name } or null.
export const findHospital = async (val) => {
  const { data, error } = await supabase.rpc('resolve_hospital', { p_code: (val || '').trim() });
  if (error) console.warn('Hospital lookup:', error.message);
  return data ? { id: data.id, name: data.name } : null;
};
