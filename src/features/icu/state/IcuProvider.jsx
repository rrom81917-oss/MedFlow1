// features/icu/state/IcuProvider.jsx
// Live ICU data for the logged-in DOCTOR roles: beds + latest vitals (Supabase fetch + realtime) and the "ICU view open" flag,
// shared by the alert banner (AppShell) and the IPD Doctor tab.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '../../../providers';
import { listIcuBeds, fetchLatestIcuVitals, subscribeToIcu } from '../../../services/supabase/icuRepo';

const IcuContext = createContext(null);

// beds + latest vitals per bed (+ realtime). hospitalId = null -> idle.
export function useIcuData(hospitalId) {
  const [beds, setBeds] = useState([]);
  const [latest, setLatest] = useState({});
  const bedsRef = useRef([]);

  const load = useCallback(async () => {
    if (!hospitalId) {
      setBeds([]);
      setLatest({});
      return;
    }
    const { data: b, error } = await listIcuBeds(hospitalId);
    if (error) {
      console.error('icu_beds:', error.message);
      return;
    }
    bedsRef.current = b || [];
    setBeds(b || []);
    const occ = (b || []).filter((x) => x.patient_id);
    const res = await Promise.all(occ.map((x) => fetchLatestIcuVitals(x.id, x.patient_id)));
    const map = {};
    occ.forEach((x, i) => {
      if (res[i].data && res[i].data[0]) map[x.id] = res[i].data[0];
    });
    setLatest(map);
  }, [hospitalId]);

  useEffect(() => {
    if (!hospitalId) return;
    load();
    return subscribeToIcu(hospitalId, {
      onBedsChange: load,
      onVitalsInsert: (r) => {
        const bed = bedsRef.current.find((x) => x.id === r.bed_id);
        if (!bed || bed.patient_id !== r.patient_id) return;
        setLatest((prev) =>
          prev[r.bed_id] && new Date(prev[r.bed_id].recorded_at) > new Date(r.recorded_at) ? prev : { ...prev, [r.bed_id]: r }
        );
      },
    });
  }, [hospitalId, load]);

  return { beds, latest, reload: load };
}

export function IcuProvider({ children }) {
  const { currentRole } = useAuth();
  const icuEnabled = ['doctor', 'ipd_doctor'].includes(currentRole?.role) && !!currentRole?.hospitalId;
  const icu = useIcuData(icuEnabled ? currentRole.hospitalId : null);
  const [ipdIcuView, setIpdIcuView] = useState(false);

  const value = useMemo(() => ({ icu, icuEnabled, ipdIcuView, setIpdIcuView }), [icu, icuEnabled, ipdIcuView]);
  return <IcuContext.Provider value={value}>{children}</IcuContext.Provider>;
}

// No provider (e.g. a page rendered alone in a test) -> ICU disabled.
const NO_ICU = { icu: { beds: [], latest: {}, reload: () => {} }, icuEnabled: false, ipdIcuView: false, setIpdIcuView: () => {} };

export function useIcu() {
  return useContext(IcuContext) || NO_ICU;
}
