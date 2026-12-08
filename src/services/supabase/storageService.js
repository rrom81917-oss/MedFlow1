// services/supabase/storageService.js
// Extracted verbatim from App.jsx (refactor Phase 2). I/O lives here, not in components.

import { supabase } from '../../lib/supabaseClient';

// --- Supabase Storage Upload Helper ---
export const uploadImageToStorage = async (file, folder = 'clinical') => {
  const fileExt = file.name.split('.').pop();
  const fileName = `${folder}/${Date.now()}-${Math.random().toString(36).slice(2)}.${fileExt}`;
  const { data, error } = await supabase.storage
    .from('patient-images')
    .upload(fileName, file);
  if (error) {
    console.error('Image upload failed:', error);
    return null;
  }
  const { data: urlData } = supabase.storage
    .from('patient-images')
    .getPublicUrl(fileName);
  return urlData.publicUrl;
};
