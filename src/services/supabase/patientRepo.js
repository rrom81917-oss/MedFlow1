// services/supabase/patientRepo.js - patients table. Rows are DB-shaped; map with mappers/patientMapper.
import { supabase } from '../../lib/supabaseClient';

// Patients that must stay in the live list: not discharged, or lab pending, or doctor review pending.
export const listActivePatients = (hospitalId) =>
  supabase
    .from('patients').select('*')
    .eq('hospital_id', hospitalId)
    .or('status.neq.Discharged,lab_status.eq.Pending,pending_doctor_review.eq.true')
    .order('created_at', { ascending: false });

// Realtime: calls onChange on any insert/update/delete. Returns an unsubscribe function (use as effect cleanup).
export const subscribeToPatients = (hospitalId, onChange) => {
  const channel = supabase
    .channel(`patients-${hospitalId}`)
    .on('postgres_changes',
      { event: '*', schema: 'public', table: 'patients', filter: `hospital_id=eq.${hospitalId}` },
      onChange)
    .subscribe((status) => {
      console.log('Realtime channel status (patients):', status);
    });
  return () => supabase.removeChannel(channel);
};

export const updatePatient = (dbId, patch) =>
  supabase.from('patients').update(patch).eq('id', dbId);

export const insertPatient = (row) =>
  supabase.from('patients').insert(row).select().single();

export const deletePatientRow = (dbId) =>
  supabase.from('patients').delete().eq('id', dbId);

// Includes discharged patients (used when the active list has no match).
export const searchPatientByUhidOrName = (hospitalId, q) =>
  supabase
    .from('patients').select('*')
    .eq('hospital_id', hospitalId)
    .or(`uhid.ilike.%${q}%,name.ilike.%${q}%`)
    .order('created_at', { ascending: false })
    .limit(1);

export const findLastUhidWithPrefix = (hospitalId, prefix) =>
  supabase
    .from('patients').select('uhid')
    .eq('hospital_id', hospitalId)
    .like('uhid', `${prefix}%`)
    .order('uhid', { ascending: false })
    .limit(1);

export const listLabBillRows = (hospitalId) =>
  supabase
    .from('patients')
    .select('id, name, uhid, age, gender, department, assigned_doctor, ipd_doctor_name, lab_bills')
    .eq('hospital_id', hospitalId)
    .order('created_at', { ascending: false })
    .limit(2000);

// Lab order log (one row per test) - feeds the lab / authority dashboards. Best effort: callers only warn on error.
export const insertLabOrders = (rows) =>
  supabase.from('lab_orders').insert(rows);

// Follow-up desk search: Name / UHID / ABHA ID, several matches (includes discharged patients).
export const searchPatientsForDesk = (hospitalId, q, limit = 8) => {
  const safe = String(q).replace(/[,()%*\\]/g, ' ').trim();
  const digits = safe.replace(/\D/g, '');
  const conds = [`uhid.ilike.%${safe}%`, `name.ilike.%${safe}%`, `abha_number.ilike.%${safe}%`];
  if (digits.length >= 4 && digits !== safe) conds.push(`abha_number.ilike.%${digits}%`);
  return supabase
    .from('patients').select('*')
    .eq('hospital_id', hospitalId)
    .or(conds.join(','))
    .order('created_at', { ascending: false })
    .limit(limit);
};
