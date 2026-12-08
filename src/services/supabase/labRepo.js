// services/supabase/labRepo.js - lab_tests table (test availability) + lab-desk patient lookup + lab_orders status.
// Same style as the other repos: functions return the Supabase query (awaitable -> { data, error }).
import { supabase } from '../../lib/supabaseClient';

// One row per (hospital, test). A test with no row counts as Available.
export const listLabTests = (hospitalId) =>
  supabase.from('lab_tests').select('test_name, category, available').eq('hospital_id', hospitalId);

export const upsertLabTest = (row) =>
  supabase.from('lab_tests').upsert(row, { onConflict: 'hospital_id,test_name' });

// Lookup for the "Add Pt" tab: UHID, name or ABHA number / address. Includes discharged patients.
export const searchPatientsForLab = (hospitalId, q) => {
  const safe = String(q || '').replace(/[,()%*\\]/g, ' ').trim(); // these characters would break the PostgREST or() filter
  return supabase
    .from('patients')
    .select('*')
    .eq('hospital_id', hospitalId)
    .or(`uhid.ilike.%${safe}%,name.ilike.%${safe}%,abha_number.ilike.%${safe}%,abha_address.ilike.%${safe}%`)
    .order('created_at', { ascending: false })
    .limit(8);
};

// Keeps the lab_orders dashboard feed in step with accept / reject. Best effort: callers only warn on error.
export const updateLabOrderStatus = (patientDbId, testName, patch) =>
  supabase.from('lab_orders').update(patch).eq('patient_id', patientDbId).eq('test_name', testName);
