// services/supabase/settingsRepo.js - hospital_settings table.
// Functions return the Supabase query (awaitable, resolves to { data, error }), same as the old inline calls.
import { supabase } from '../../lib/supabaseClient';

export const fetchSettingsRow = (hospitalId) =>
  supabase.from('hospital_settings').select('*').eq('hospital_id', hospitalId).single();

export const upsertSettingsRow = (row) =>
  supabase.from('hospital_settings').upsert(row, { onConflict: 'hospital_id' });
