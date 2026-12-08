// services/supabase/authorityRepo.js - THO / CDHO / RDD dashboard: facility list, live stats, facility creation.
import { supabase } from '../../lib/supabaseClient';

// Facilities inside the authority's jurisdiction, limited to the facility types it may see.
export const listFacilitiesForAuthority = (authority, visibleTypes) => {
  let q = supabase.from('hospital_settings')
    .select('hospital_id, name, hospital_code, facility_type, taluka, district, region')
    .in('facility_type', visibleTypes || []);
  if (authority.role === 'THO') {
    q = q.ilike('taluka', authority.taluka || '');
    if (authority.district) q = q.ilike('district', authority.district);
  } else if (authority.role === 'CDHO') q = q.ilike('district', authority.district || '');
  else q = q.ilike('region', authority.region || '');
  return q;
};

export const fetchFacilityStats = (ids) => supabase.rpc('authority_facility_stats', { p_ids: ids });

export const listUsedHospitalCodes = (prefix) =>
  supabase.from('hospital_settings').select('hospital_code').ilike('hospital_code', `${prefix}%`);

export const insertHospital = (row) => supabase.from('hospitals').insert(row).select('id').single();

export const deleteHospital = (id) => supabase.from('hospitals').delete().eq('id', id);

export const insertFacilitySettings = (row) => supabase.from('hospital_settings').insert(row);
