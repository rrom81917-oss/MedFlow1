// services/bridge/techoAlerts.js - TeCHO+ alert lookup through the state bridge (same endpoint as TechoAlertBanner).
// Small in-memory cache so the queue tab does not hit the bridge again for every re-render / tab switch.
import { bridgeFetch } from '../../lib/bridgeApi';

const TTL_MS = 5 * 60 * 1000;
const cache = new Map(); // `${facilityId}:${identifier}` -> { at, data }

export const techoIdentifier = (patient) => patient?.abhaNumber || patient?.contact || '';

// Resolves with the bridge payload ({ alerts: [{severity, message, code}], member, maternal, child, ncd, source, stale }).
// Rejects with the bridge error (e.offline = true when the bridge / network is down).
export const fetchTechoAlerts = async (facilityId, identifier, { force = false } = {}) => {
  const key = `${facilityId}:${identifier}`;
  const hit = cache.get(key);
  if (!force && hit && Date.now() - hit.at < TTL_MS) return hit.data;
  const data = await bridgeFetch(`/techo/alerts?q=${encodeURIComponent(identifier)}`, { facilityId, timeoutMs: 8000 });
  cache.set(key, { at: Date.now(), data });
  return data;
};

export const clearTechoAlertCache = () => cache.clear();
