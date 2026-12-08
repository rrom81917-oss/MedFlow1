// features/ipd/hooks/useWardNotifications.js
// "Pharmacy sent it" / "lab report ready" updates for this ward PC. What the PC has already seen is remembered in
// localStorage; the first time a ward PC opens, everything already there counts as seen (no flood of old items).
import { useCallback, useEffect, useMemo, useState } from 'react';
import { wardUpdates } from '../../../domain/ipdNursing';

const load = (key) => {
  try {
    return JSON.parse(localStorage.getItem(key)) || { init: false, keys: [] };
  } catch {
    return { init: false, keys: [] };
  }
};

export function useWardNotifications(patients, hospitalId, ward) {
  const storeKey = `medflow.wardAck.v1.${hospitalId || 'h'}.${ward || 'all'}`;
  const [ack, setAck] = useState(() => load(storeKey));
  const updates = useMemo(() => patients.flatMap(wardUpdates), [patients]);

  const persist = useCallback(
    (next) => {
      setAck(next);
      try {
        localStorage.setItem(storeKey, JSON.stringify({ ...next, keys: next.keys.slice(-500) }));
      } catch {
        /* storage blocked: updates will just show again after a refresh */
      }
    },
    [storeKey]
  );

  useEffect(() => {
    if (!ack.init && patients.length > 0) persist({ init: true, keys: updates.map((u) => u.key) });
  }, [ack.init, patients.length, updates, persist]);

  const unseen = useMemo(() => (ack.init ? updates.filter((u) => !ack.keys.includes(u.key)) : []), [ack, updates]);
  const markSeen = (keys) => persist({ init: true, keys: [...new Set([...ack.keys, ...(keys || unseen.map((u) => u.key))])] });

  return { unseen, markSeen };
}
