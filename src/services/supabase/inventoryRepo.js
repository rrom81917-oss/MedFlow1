// services/supabase/inventoryRepo.js - pharmacy inventory table.
import { supabase } from '../../lib/supabaseClient';

export const listInventory = (hospitalId) =>
  supabase.from('inventory').select('*').eq('hospital_id', hospitalId).order('name');

// Returns an unsubscribe function (use as effect cleanup).
export const subscribeToInventory = (hospitalId, onChange) => {
  const channel = supabase
    .channel(`inventory-${hospitalId}`)
    .on('postgres_changes',
      { event: '*', schema: 'public', table: 'inventory', filter: `hospital_id=eq.${hospitalId}` },
      onChange)
    .subscribe();
  return () => supabase.removeChannel(channel);
};

export const insertInventoryItem = (row) =>
  supabase.from('inventory').insert(row).select().single();

export const insertInventoryRows = (rows) =>
  supabase.from('inventory').insert(rows);

export const updateInventoryItem = (id, patch) =>
  supabase.from('inventory').update(patch).eq('id', id);

export const deleteInventoryItem = (id) =>
  supabase.from('inventory').delete().eq('id', id);
