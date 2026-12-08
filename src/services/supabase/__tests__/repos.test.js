import { describe, it, expect, vi, beforeEach } from 'vitest';

const h = vi.hoisted(() => {
  const state = { calls: [], results: [], removed: [] };
  const builder = new Proxy({}, {
    get: (_, prop) => {
      if (prop === 'then') return (res) => res(state.results.length ? state.results.shift() : { data: null, error: null });
      return (...args) => { state.calls.push([prop, ...args]); return builder; };
    },
  });
  const supabase = {
    from: (t) => { state.calls.push(['from', t]); return builder; },
    channel: (n) => { state.calls.push(['channel', n]); return builder; },
    removeChannel: (c) => { state.removed.push(c); },
    auth: { signInWithPassword: (a) => { state.calls.push(['signIn', a]); return Promise.resolve({}); }, signOut: () => Promise.resolve() },
  };
  return { state, supabase, builder };
});
vi.mock('../../../lib/supabaseClient', () => ({ supabase: h.supabase }));

import { findHospital } from '../authService';
import { searchPatientByUhidOrName, findLastUhidWithPrefix, subscribeToPatients, insertPatient, listActivePatients } from '../patientRepo';
import { insertInventoryItem, updateInventoryItem, subscribeToInventory } from '../inventoryRepo';
import { upsertSettingsRow } from '../settingsRepo';
import { signInWithPassword } from '../authService';

beforeEach(() => { h.state.calls.length = 0; h.state.results.length = 0; h.state.removed.length = 0; });
const names = () => h.state.calls.map(c => c[0]);

describe('findHospital', () => {
  it('tries code, then name, then id and returns the first hit', async () => {
    h.state.results.push({ data: null, error: null }, { data: { id: 'h1', name: 'CHC' }, error: null });
    expect(await findHospital('CHC-DHU-01')).toEqual({ id: 'h1', name: 'CHC' });
    expect(names()).toContain('eq');
    expect(names()).toContain('ilike');
  });
  it('returns null when nothing matches and warns on errors', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    h.state.results.push({ data: null, error: { message: 'boom' } }, { data: null, error: null }, { data: null, error: null });
    expect(await findHospital('x')).toBeNull();
    expect(warn).toHaveBeenCalledWith('Hospital lookup:', 'boom');
  });
});

describe('patientRepo', () => {
  it('searchPatientByUhidOrName builds the or() filter, newest first, limit 1', async () => {
    await searchPatientByUhidOrName('H1', 'abc');
    expect(h.state.calls).toContainEqual(['or', 'uhid.ilike.%abc%,name.ilike.%abc%']);
    expect(h.state.calls).toContainEqual(['limit', 1]);
    expect(h.state.calls).toContainEqual(['eq', 'hospital_id', 'H1']);
  });
  it('findLastUhidWithPrefix', async () => {
    await findLastUhidWithPrefix('H1', 'CHCD/2026/');
    expect(h.state.calls).toContainEqual(['like', 'uhid', 'CHCD/2026/%']);
    expect(h.state.calls).toContainEqual(['order', 'uhid', { ascending: false }]);
  });
  it('listActivePatients keeps lab-pending and review-pending patients in the list', async () => {
    await listActivePatients('H1');
    expect(h.state.calls).toContainEqual(['or', 'status.neq.Discharged,lab_status.eq.Pending,pending_doctor_review.eq.true']);
  });
  it('insertPatient inserts then select().single()', async () => {
    await insertPatient({ name: 'A' });
    expect(names().slice(-3)).toEqual(['insert', 'select', 'single']);
  });
  it('subscribeToPatients returns an unsubscribe that removes the channel', () => {
    const off = subscribeToPatients('H1', () => {});
    expect(h.state.calls[0]).toEqual(['channel', 'patients-H1']);
    off();
    expect(h.state.removed.length).toBe(1);
  });
});

describe('inventoryRepo / settingsRepo / auth', () => {
  it('insertInventoryItem uses select().single()', async () => {
    await insertInventoryItem({ name: 'x' });
    expect(names().slice(-3)).toEqual(['insert', 'select', 'single']);
  });
  it('updateInventoryItem patches by id', async () => {
    await updateInventoryItem(5, { stock: 3 });
    expect(h.state.calls).toContainEqual(['update', { stock: 3 }]);
    expect(h.state.calls).toContainEqual(['eq', 'id', 5]);
  });
  it('subscribeToInventory channel naming + cleanup', () => {
    const off = subscribeToInventory('H2', () => {});
    expect(h.state.calls[0]).toEqual(['channel', 'inventory-H2']);
    off();
    expect(h.state.removed.length).toBe(1);
  });
  it('upsertSettingsRow upserts on hospital_id conflict', async () => {
    await upsertSettingsRow({ hospital_id: 'H1' });
    expect(h.state.calls).toContainEqual(['upsert', { hospital_id: 'H1' }, { onConflict: 'hospital_id' }]);
  });
  it('signInWithPassword maps to Supabase auth payload', async () => {
    await signInWithPassword('a@b.c', 'pw');
    expect(h.state.calls).toContainEqual(['signIn', { email: 'a@b.c', password: 'pw' }]);
  });
});
