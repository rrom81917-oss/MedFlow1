// services/supabase/icuRepo.js - ICU beds, vitals log, share links and the public tele-ICU snapshot.
import { supabase } from '../../lib/supabaseClient';

export const listIcuBeds = (hospitalId) =>
  supabase.from('icu_beds')
    .select('*, patients(id, name, age, gender, uhid, diagnoses, complaint)')
    .eq('hospital_id', hospitalId).order('bed_code');

export const fetchLatestIcuVitals = (bedId, patientId) =>
  supabase.from('icu_vitals_log').select('*')
    .eq('bed_id', bedId).eq('patient_id', patientId).order('recorded_at', { ascending: false }).limit(1);

// Realtime: bed changes -> onBedsChange(); new vitals row -> onVitalsInsert(row). Returns an unsubscribe function.
export const subscribeToIcu = (hospitalId, { onBedsChange, onVitalsInsert }) => {
  const ch = supabase.channel(`icu-${hospitalId}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'icu_beds', filter: `hospital_id=eq.${hospitalId}` }, onBedsChange)
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'icu_vitals_log', filter: `hospital_id=eq.${hospitalId}` },
      (p) => onVitalsInsert(p.new))
    .subscribe();
  return () => { supabase.removeChannel(ch); };
};

export const fetchManualVitalsTrend = (bedId, patientId) =>
  supabase.from('icu_vitals_log').select('*').eq('bed_id', bedId).eq('patient_id', patientId)
    .eq('source', 'manual').order('recorded_at', { ascending: false }).limit(48);

export const fetchIoRowsSince = (bedId, patientId, sinceIso) =>
  supabase.from('icu_vitals_log').select('intake_ml, output_ml').eq('bed_id', bedId).eq('patient_id', patientId)
    .gte('recorded_at', sinceIso).or('intake_ml.not.is.null,output_ml.not.is.null');

export const insertIcuVitals = (row) => supabase.from('icu_vitals_log').insert(row);

export const insertIcuShareLink = (row) => supabase.from('icu_share_links').insert(row);

export const fetchIcuShareSnapshot = (token) => supabase.rpc('icu_share_snapshot', { p_token: token });

export const assignIcuBed = (bedId, patientId) =>
  supabase.from('icu_beds').update({ patient_id: patientId, admitted_at: new Date().toISOString() }).eq('id', bedId);

export const freeIcuBed = (bedId) =>
  supabase.from('icu_beds').update({ patient_id: null, admitted_at: null }).eq('id', bedId);

export const insertIcuBed = (hospitalId, bedCode) =>
  supabase.from('icu_beds').insert({ hospital_id: hospitalId, bed_code: bedCode });

export const setIcuBridgeId = (bedId, value) =>
  supabase.from('icu_beds').update({ device_bridge_id: value || null }).eq('id', bedId);
