import { getDbJwt } from './supabaseClient';

const rawBase = (import.meta.env.VITE_BRIDGE_API_URL || 'http://localhost:4000/api/state-bridge').replace(/\/$/, '');
const BASE = rawBase.endsWith('/api/state-bridge') ? rawBase : `${rawBase}/api/state-bridge`;


export async function bridgeFetch(path, { method = 'GET', body, facilityId, timeoutMs = 10000 } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  // The facility comes from the login JWT on the server; facilityId is kept in the signature for old callers but is not sent.
  void facilityId;
  const jwt = await getDbJwt();
  if (jwt) headers.Authorization = `Bearer ${jwt}`;

  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  let res;
  try {
    res = await fetch(`${BASE}${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined, signal: ctl.signal });
  } catch (e) {
    clearTimeout(timer);
    const err = new Error('State bridge unreachable');
    err.offline = true;
    throw err;
  }
  clearTimeout(timer);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status})`);
    err.status = res.status;
    err.code = data.code;
    throw err;
  }
  return data;
}

