// providers/InventoryProvider.jsx
// Pharmacy inventory for the current hospital: loaded from Supabase + realtime refresh.
// Mutations (add/edit/delete/dispense) still live in App.jsx and call setInventory (moves to features/pharmacy in Phase 5).
import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { useAuth } from './AuthProvider';
import { listInventory, subscribeToInventory } from '../services/supabase/inventoryRepo';

const InventoryContext = createContext(null);

export function InventoryProvider({ children }) {
  const { currentRole } = useAuth();
  const [inventory, setInventory] = useState([]);

  useEffect(() => {
    if (!currentRole?.hospitalId) return;
    const loadInv = () => listInventory(currentRole.hospitalId)
        .then(({ data }) => data && setInventory(data));
    loadInv();
    return subscribeToInventory(currentRole.hospitalId, loadInv);
  }, [currentRole?.hospitalId]);

  const value = useMemo(() => ({ inventory, setInventory }), [inventory]);
  return <InventoryContext.Provider value={value}>{children}</InventoryContext.Provider>;
}

export function useInventory() {
  const ctx = useContext(InventoryContext);
  if (!ctx) throw new Error('useInventory must be used inside <InventoryProvider>');
  return ctx;
}
