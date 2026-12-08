// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, cleanup, act, waitFor } from '@testing-library/react';

const h = vi.hoisted(() => ({ listActivePatients: vi.fn(), updatePatient: vi.fn() }));
vi.mock('../../../services/supabase/settingsRepo', () => ({ fetchSettingsRow: vi.fn().mockResolvedValue({ data: null }), upsertSettingsRow: vi.fn() }));
vi.mock('../../../services/supabase/patientRepo', () => ({ listActivePatients: h.listActivePatients, subscribeToPatients: vi.fn(() => () => {}), updatePatient: h.updatePatient }));
vi.mock('../../../services/supabase/inventoryRepo', () => ({ listInventory: vi.fn().mockResolvedValue({ data: [] }), subscribeToInventory: vi.fn(() => () => {}) }));
vi.mock('../../../services/supabase/mappers/patientMapper', () => ({ mapDbPatientToUi: (r) => r }));

import { Providers } from '../../../app/Providers';
import { useAuth, usePatients } from '../../../providers';
import { useBillingActions } from '..';

let api;
const Probe = () => { api = { ...useBillingActions(), auth: useAuth(), patients: usePatients() }; return null; };
beforeEach(async () => {
  h.updatePatient.mockResolvedValue({ error: null });
  h.listActivePatients.mockResolvedValue({ data: [{ id: 'p1', dbId: 'db1', name: 'R', billing: { items: [{ id: 1, amount: 10 }], payments: [], discount: 0, cleared: true } }], error: null });
  render(<Providers><Probe /></Providers>);
  act(() => api.auth.setCurrentRole({ role: 'reception', hospitalId: 'H1', userName: 'Rita', tabs: [] }));
  await waitFor(() => expect(api.patients.length).toBe(1));
});
afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe('useBillingActions', () => {
  it('addBillItems stamps id/date/by, appends, un-clears the bill, and persists', async () => {
    act(() => api.addBillItems(api.patients[0], [{ dept: 'Pharmacy', desc: 'Para x 10', amount: 25 }]));
    const b = api.patients[0].billing;
    expect(b.items.length).toBe(2);
    expect(b.items[1]).toMatchObject({ dept: 'Pharmacy', desc: 'Para x 10', amount: 25, by: 'Rita' });
    expect(b.items[1].id).toBeTruthy();
    expect(new Date(b.items[1].date).toString()).not.toBe('Invalid Date');
    expect(b.cleared).toBe(false);
    expect(h.updatePatient).toHaveBeenCalledWith('db1', { billing: b });
  });
  it('consecutive calls (separate renders) both land: it reads the newest copy, not a stale closure', async () => {
    const stale = api.patients[0];
    act(() => api.addBillItems(stale, [{ dept: 'A', desc: 'a', amount: 1 }]));
    act(() => api.addBillItems(stale, [{ dept: 'B', desc: 'b', amount: 2 }]));
    expect(api.patients[0].billing.items.map(i => i.dept)).toEqual([undefined, 'A', 'B']);
  });
  // Pre-existing behaviour carried over unchanged from App.jsx: latestP reads the last RENDERED list, so two calls
  // in the very same tick overwrite each other. Fixing it (functional setPatients + compute inside) is a behaviour change -> later.
  it.todo('two addBillItems calls in the same tick should both land');
});
