// features/pharmacy/hooks/useInventoryActions.js
// Inventory writes (add drug, quick stock adjust, edit price, delete, seed common drugs).
// All optimistic: the table changes at once; a failed save is rolled back with a message.
import { useEffect, useRef } from 'react';
import { showToast } from '../../../shared/ui';
import { COMMON_DRUGS } from '../../../shared/constants/commonDrugs';
import { useAuth, useInventory } from '../../../providers';
import { deleteInventoryItem, insertInventoryItem, insertInventoryRows, listInventory, updateInventoryItem } from '../../../services/supabase/inventoryRepo';

const STOCK_DEBOUNCE_MS = 500;

export function useInventoryActions() {
  const { currentRole } = useAuth();
  const { inventory, setInventory } = useInventory();
  const hospitalId = currentRole?.hospitalId;
  const pending = useRef({}); // { [id]: { timer, previous } } stock edits waiting to be saved
  const live = useRef(inventory);
  live.current = inventory;

  useEffect(() => {
    const timers = pending.current;
    return () => Object.values(timers).forEach((t) => clearTimeout(t.timer)); // saved by the next realtime load; nothing half-written
  }, []);

  const reload = async () => {
    if (!hospitalId) return;
    const { data } = await listInventory(hospitalId);
    if (data) setInventory(data);
  };

  // form: { name, dose, batch, expiry, qty, price, per, gmsclCode } -> true when saved
  const addDrug = async (form) => {
    const name = form.name.trim();
    if (!name) {
      showToast('Please enter a medicine name.');
      return false;
    }
    if (!hospitalId) {
      showToast('Hospital identification not found. Please log in again.');
      return false;
    }
    const batch = form.batch.trim();
    if (live.current.some((i) => (i.name || '').trim().toLowerCase() === name.toLowerCase() && (i.batch_no || '').trim().toLowerCase() === batch.toLowerCase())) {
      showToast('A medicine with this name and batch already exists. Please edit the existing entry.');
      return false;
    }
    const row = {
      hospital_id: hospitalId,
      name,
      dose: form.dose.trim(),
      batch_no: batch,
      expiry_date: form.expiry || null,
      stock: parseInt(form.qty, 10) || 0,
      price: form.price === '' ? null : Number(form.price),
      price_per: Number(form.per) || 1,
      gmscl_drug_code: form.gmsclCode.trim() || null,
    };
    const tempId = `tmp-${Date.now()}`;
    setInventory((prev) => [...prev, { ...row, id: tempId, _pending: true }]);
    const { data: inserted, error } = await insertInventoryItem(row);
    if (error) {
      setInventory((prev) => prev.filter((i) => i.id !== tempId));
      showToast('Could not add medicine: ' + error.message);
      return false;
    }
    setInventory((prev) => [...prev.filter((i) => i.id !== tempId && i.id !== inserted.id), inserted]);
    showToast(`${name} added to inventory.`);
    return true;
  };

  // Quick +/- or typed stock: shows immediately, saved 0.5 s after the last change.
  const setStock = (item, rawValue) => {
    const value = Math.max(parseInt(rawValue, 10) || 0, 0);
    const entry = pending.current[item.id] || { previous: Number(item.stock) || 0 };
    clearTimeout(entry.timer);
    setInventory((prev) => prev.map((i) => (i.id === item.id ? { ...i, stock: value } : i)));
    entry.timer = setTimeout(async () => {
      const { previous } = entry;
      delete pending.current[item.id];
      const { error } = await updateInventoryItem(item.id, { stock: value });
      if (error) {
        setInventory((prev) => prev.map((i) => (i.id === item.id ? { ...i, stock: previous } : i)));
        showToast(`Could not save stock for ${item.name}: ${error.message}`);
      }
    }, STOCK_DEBOUNCE_MS);
    pending.current[item.id] = entry;
  };

  const savePrice = async (item, { price, per }) => {
    const patch = { price: price === '' ? null : Number(price), price_per: Number(per) || 1 };
    const before = { price: item.price, price_per: item.price_per };
    setInventory((prev) => prev.map((i) => (i.id === item.id ? { ...i, ...patch } : i)));
    const { error } = await updateInventoryItem(item.id, patch);
    if (error) {
      setInventory((prev) => prev.map((i) => (i.id === item.id ? { ...i, ...before } : i)));
      showToast('Could not update: ' + error.message);
      return false;
    }
    return true;
  };

  const deleteDrug = async (item) => {
    if (!window.confirm(`Delete "${item.name}"${item.batch_no ? ` (batch ${item.batch_no})` : ''} from inventory?`)) return;
    setInventory((prev) => prev.filter((i) => i.id !== item.id));
    const { error } = await deleteInventoryItem(item.id);
    if (error) {
      setInventory((prev) => (prev.some((i) => i.id === item.id) ? prev : [...prev, item]));
      showToast('Could not delete: ' + error.message);
    }
  };

  const seedCommonDrugs = async () => {
    if (!hospitalId) return;
    if (!window.confirm('200 jevi common drugs (stock 100 sathe) add karvi? Je pehla thi che e skip thase.')) return;
    const existing = new Set(live.current.map((i) => (i.name || '').trim().toLowerCase()));
    const rows = COMMON_DRUGS.filter((n) => !existing.has(n.toLowerCase())).map((name) => ({ hospital_id: hospitalId, name, stock: 100 }));
    if (rows.length === 0) {
      showToast('All drugs have already been added.');
      return;
    }
    const { error } = await insertInventoryRows(rows);
    if (error) {
      showToast('Could not add drugs: ' + error.message);
      return;
    }
    await reload();
    showToast(`${rows.length} drugs added.`);
  };

  return { inventory, addDrug, setStock, savePrice, deleteDrug, seedCommonDrugs, reload };
}
