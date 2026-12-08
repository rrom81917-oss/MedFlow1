// lib/supabaseClient.js - one Supabase client for the whole app.
// Staff log in through the app_users RPCs (not Supabase Auth). verify_user_login returns a short-lived JWT carrying
// hospital_id + app_role; every REST / storage / realtime call sends it, so Row Level Security can scope rows per hospital.
// Without a JWT the browser is plain "anon" and the database returns nothing (see 20261208b_rls_hospital_scope.sql).
import { createClient } from '@supabase/supabase-js';

const URL = import.meta.env.VITE_SUPABASE_URL;
const ANON = import.meta.env.VITE_SUPABASE_ANON_KEY;
const DB_KEY = 'medflow_db_jwt_v1';
const SESSION_KEYS = ['medflow_session_v2', 'medflow_authority_v1'];   // older logins saved before the JWT existed

let jwt = null;
let sessionToken = null;
let refreshing = null;

const jwtExp = (t) => {
  try {
    const b = t.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(atob(b)).exp * 1000;
  } catch {
    return 0;
  }
};

const persist = () => {
  try {
    if (jwt || sessionToken) localStorage.setItem(DB_KEY, JSON.stringify({ jwt, token: sessionToken }));
    else localStorage.removeItem(DB_KEY);
  } catch { /* storage blocked */ }
};

try {
  const saved = JSON.parse(localStorage.getItem(DB_KEY) || 'null');
  if (saved) { jwt = saved.jwt || null; sessionToken = saved.token || null; }
  if (!sessionToken) {
    for (const k of SESSION_KEYS) {
      const v = JSON.parse(localStorage.getItem(k) || 'null');
      const t = v?.token || v?.currentRole?.token;
      if (t) { sessionToken = t; break; }
    }
  }
} catch { /* ignore */ }

// Raw fetch (not the client) so a refresh can never wait on itself.
async function refreshJwt() {
  if (!sessionToken) return null;
  if (!refreshing) {
    refreshing = (async () => {
      try {
        const res = await fetch(`${URL}/rest/v1/rpc/refresh_db_jwt`, {
          method: 'POST',
          headers: { apikey: ANON, Authorization: `Bearer ${ANON}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ p_token: sessionToken }),
        });
        const data = await res.json().catch(() => null);
        if (data?.ok && data.jwt) {
          jwt = data.jwt;
          persist();
          supabase.realtime.setAuth(jwt);
        } else if (data && data.error === 'SESSION_EXPIRED') {
          clearDbSession();
          window.dispatchEvent(new Event('medflow:session-expired'));
        }
      } catch { /* offline: keep the old token, next call retries */ } finally {
        refreshing = null;
      }
      return jwt;
    })();
  }
  return refreshing;
}

// Fresh JWT (refreshed when it expires within a minute). Used by authFetch and by the bridge API calls.
export async function getDbJwt() {
  if (sessionToken && (!jwt || jwtExp(jwt) - Date.now() < 60000)) await refreshJwt();
  return jwt;
}

// Call with the verify_user_login result right after a successful login.
export function setDbSession(res) {
  if (!res) return;
  jwt = res.jwt || null;
  sessionToken = res.token || null;
  persist();
  if (jwt) supabase.realtime.setAuth(jwt);
}

export function clearDbSession() {
  jwt = null;
  sessionToken = null;
  persist();
  try { supabase.realtime.setAuth(ANON); } catch { /* ignore */ }
}

const authFetch = async (input, init = {}) => {
  const t = await getDbJwt();
  if (!t) return fetch(input, init);
  const headers = new Headers(init.headers || {});
  headers.set('Authorization', `Bearer ${t}`);
  const res = await fetch(input, { ...init, headers });
  if (res.status === 401) {
    const body = await res.clone().text().catch(() => '');
    if (/JWT|JWS|signature|expired/i.test(body)) {
      console.warn('[medflow] Supabase rejected the login JWT:', body.slice(0, 200),
        '- check that app_secrets.jwt_secret equals Project Settings > API > JWT Secret (legacy), no spaces/newline.');
      return fetch(input, init);   // anon retry: works until RLS is switched on, then returns nothing
    }
  }
  return res;
};

export const supabase = createClient(URL, ANON, { global: { fetch: authFetch } });
if (jwt) supabase.realtime.setAuth(jwt);
