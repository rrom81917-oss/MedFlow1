// features/lab/hooks/useLabTests.js
// The lab's test catalogue + Available / Unavailable switch per test.
// Persisted in the Supabase `lab_tests` table (one row per hospital + test); optimistic with rollback on error.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '../../../providers';
import { listLabTests, upsertLabTest } from '../../../services/supabase/labRepo';
import { getTestCategory } from '../../../domain/labTests';
import { DEFAULT_LAB_CATALOG, buildUnavailableKeys, isTestUnavailable, orderedTests } from '../../../domain/labQueue';
import { showToast } from '../../../shared/ui';

export function useLabTests(patients) {
  const { currentRole } = useAuth();
  const hospitalId = currentRole?.hospitalId;
  const [rows, setRows] = useState([]); // [{ test_name, category, available }]
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState('');

  const refresh = useCallback(async () => {
    if (!hospitalId) return;
    setLoading(true);
    const { data, error } = await listLabTests(hospitalId);
    setLoading(false);
    if (error) {
      console.warn('lab_tests load:', error.message);
      setLoadError(error.message);
      return;
    }
    setLoadError('');
    setRows(data || []);
  }, [hospitalId]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  // catalogue = built-in list + saved rows + every test doctors have actually ordered
  const catalog = useMemo(() => {
    const byName = new Map();
    const add = (name, available = true) => {
      const key = String(name || '').trim();
      if (key && key !== 'General Test' && !byName.has(key.toLowerCase())) {
        byName.set(key.toLowerCase(), { name: key, category: getTestCategory(key), available });
      }
    };
    rows.forEach((r) => {
      byName.set(String(r.test_name).toLowerCase(), {
        name: r.test_name,
        category: r.category || getTestCategory(r.test_name),
        available: r.available !== false,
      });
    });
    DEFAULT_LAB_CATALOG.forEach((n) => add(n));
    (patients || []).forEach((p) => orderedTests(p).forEach((n) => add(n)));
    return Array.from(byName.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [rows, patients]);

  const unavailableKeys = useMemo(() => buildUnavailableKeys(catalog.filter((t) => !t.available).map((t) => t.name)), [catalog]);
  const isUnavailable = useCallback((name) => isTestUnavailable(unavailableKeys, name), [unavailableKeys]);

  const setAvailable = useCallback(
    async (name, available) => {
      if (!hospitalId) return false;
      const before = rows;
      const row = { test_name: name, category: getTestCategory(name), available };
      setRows((prev) => [...prev.filter((r) => String(r.test_name).toLowerCase() !== name.toLowerCase()), row]);
      const { error } = await upsertLabTest({
        hospital_id: hospitalId,
        ...row,
        updated_by: currentRole?.userName || '',
        updated_at: new Date().toISOString(),
      });
      if (error) {
        setRows(before);
        showToast(`Could not save "${name}": ${error.message}`);
        return false;
      }
      return true;
    },
    [hospitalId, rows, currentRole?.userName]
  );

  const addTest = useCallback(
    async (rawName) => {
      const name = String(rawName || '').trim();
      if (!name) return false;
      if (catalog.some((t) => t.name.toLowerCase() === name.toLowerCase())) {
        showToast('That test is already in the list.');
        return false;
      }
      return setAvailable(name, true);
    },
    [catalog, setAvailable]
  );

  return { catalog, loading, loadError, refresh, isUnavailable, setAvailable, addTest };
}
