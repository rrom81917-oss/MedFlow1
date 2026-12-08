// features/doctor/hooks/useTechoQueueAlerts.js
// Looks up TeCHO+ alerts for the waiting patients (only while the TeCHO+ tab is open), 3 at a time.
import { useEffect, useRef, useState } from 'react';
import { fetchTechoAlerts, techoIdentifier } from '../../../services/bridge/techoAlerts';

// results: { [patientId]: { status: 'loading' | 'ok' | 'error', alerts: [], offline?: bool, message?: string } }
export function useTechoQueueAlerts(patients, facilityId, enabled) {
  const [results, setResults] = useState({});
  const requested = useRef(new Set());
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const idsKey = patients.map((p) => `${p.id}:${techoIdentifier(p)}`).join('|');

  useEffect(() => {
    if (!enabled || !facilityId) return;
    const todo = patients.filter((p) => techoIdentifier(p) && !requested.current.has(`${facilityId}:${p.id}`));
    if (todo.length === 0) return;
    todo.forEach((p) => requested.current.add(`${facilityId}:${p.id}`));
    setResults((prev) => {
      const next = { ...prev };
      todo.forEach((p) => {
        next[p.id] = { status: 'loading', alerts: [] };
      });
      return next;
    });
    const queue = [...todo];
    const worker = async () => {
      while (queue.length && mounted.current) {
        const p = queue.shift();
        try {
          const data = await fetchTechoAlerts(facilityId, techoIdentifier(p));
          if (mounted.current) setResults((prev) => ({ ...prev, [p.id]: { status: 'ok', alerts: data?.alerts || [] } }));
        } catch (e) {
          requested.current.delete(`${facilityId}:${p.id}`); // allow a retry the next time the tab opens
          if (mounted.current) {
            setResults((prev) => ({ ...prev, [p.id]: { status: 'error', alerts: [], offline: !!e.offline, message: e.message } }));
          }
        }
      }
    };
    Promise.all([worker(), worker(), worker()]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, facilityId, idsKey]);

  return results;
}
