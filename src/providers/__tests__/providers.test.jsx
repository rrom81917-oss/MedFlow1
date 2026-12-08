// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, act, cleanup, waitFor } from '@testing-library/react';

const h = vi.hoisted(() => ({
  fetchSettingsRow: vi.fn(), upsertSettingsRow: vi.fn(),
  listActivePatients: vi.fn(), subscribeToPatients: vi.fn(), updatePatient: vi.fn(),
  listInventory: vi.fn(), subscribeToInventory: vi.fn(),
}));
vi.mock('../../services/supabase/settingsRepo', () => ({ fetchSettingsRow: h.fetchSettingsRow, upsertSettingsRow: h.upsertSettingsRow }));
vi.mock('../../services/supabase/patientRepo', () => ({ listActivePatients: h.listActivePatients, subscribeToPatients: h.subscribeToPatients, updatePatient: h.updatePatient }));
vi.mock('../../services/supabase/inventoryRepo', () => ({ listInventory: h.listInventory, subscribeToInventory: h.subscribeToInventory }));
vi.mock('../../services/supabase/mappers/patientMapper', () => ({ mapDbPatientToUi: (r) => ({ id: r.id, name: r.name }) }));

import { AuthProvider, useAuth, HospitalSettingsProvider, useHospitalSettings, InventoryProvider, useInventory, PatientsProvider, usePatients, usePatientActions } from '..';
import { Providers } from '../../app/Providers';
import { SESSION_KEY } from '../../shared/utils/session';

let api;
const Probe = ({ hook, name }) => { api[name] = hook(); return null; };
const Tree = ({ children }) => (
  <AuthProvider><HospitalSettingsProvider><InventoryProvider><PatientsProvider>{children}</PatientsProvider></InventoryProvider></HospitalSettingsProvider></AuthProvider>
);
const mountAll = () => render(
  <Tree>
    <Probe name="auth" hook={useAuth} /><Probe name="settings" hook={useHospitalSettings} />
    <Probe name="inv" hook={useInventory} /><Probe name="patients" hook={usePatients} /><Probe name="actions" hook={usePatientActions} />
  </Tree>
);

beforeEach(() => {
  api = {}; localStorage.clear();
  h.fetchSettingsRow.mockResolvedValue({ data: null });
  h.listActivePatients.mockResolvedValue({ data: [], error: null });
  h.subscribeToPatients.mockReturnValue(vi.fn());
  h.listInventory.mockResolvedValue({ data: [] });
  h.subscribeToInventory.mockReturnValue(vi.fn());
  h.upsertSettingsRow.mockResolvedValue({ error: null });
  h.updatePatient.mockResolvedValue({ error: null });
});
afterEach(() => { cleanup(); vi.clearAllMocks(); vi.useRealTimers(); });

describe('hooks outside their provider', () => {
  it('throw a clear error', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const C = () => { useAuth(); return null; };
    expect(() => render(<C />)).toThrow(/AuthProvider/);
    spy.mockRestore();
  });
});

describe('AuthProvider', () => {
  it('starts logged out, and restores the saved session', () => {
    mountAll();
    expect(api.auth.currentRole).toBeNull();
    expect(api.auth.isLoggedIn).toBe(false);
    cleanup();
    localStorage.setItem(SESSION_KEY, JSON.stringify({ currentRole: { role: 'doctor', hospitalId: 'H1', tabs: ['doctor'] }, activeTab: 'doctor' }));
    mountAll();
    expect(api.auth.currentRole.role).toBe('doctor');
    expect(api.auth.isLoggedIn).toBe(true);
  });
  it('setters update state for consumers', () => {
    mountAll();
    act(() => api.auth.setCurrentRole({ role: null, hospitalId: 'H1', tabs: [] }));
    expect(api.auth.currentRole.hospitalId).toBe('H1');
    act(() => api.auth.setAuthLoading(true));
    expect(api.auth.authLoading).toBe(true);
  });
});

describe('HospitalSettingsProvider', () => {
  it('does nothing without a hospital, loads settings once a hospital is selected', async () => {
    h.fetchSettingsRow.mockResolvedValue({ data: { name: 'Loaded CHC', wards: ['W1'] } });
    mountAll();
    expect(h.fetchSettingsRow).not.toHaveBeenCalled();
    act(() => api.auth.setCurrentRole({ role: null, hospitalId: 'H1', tabs: [] }));
    await waitFor(() => expect(api.settings.settingsLoaded).toBe(true));
    expect(h.fetchSettingsRow).toHaveBeenCalledWith('H1');
    expect(api.settings.hospitalInfo.name).toBe('Loaded CHC');
    expect(api.settings.hospitalInfo.wards).toEqual(['W1']);
  });
  it('updateHospitalInfo and setRoleUsers patch state', async () => {
    mountAll();
    act(() => api.settings.updateHospitalInfo('name', 'X'));
    expect(api.settings.hospitalInfo.name).toBe('X');
    act(() => api.settings.setRoleUsers('lab', [{ userId: 'l1' }]));
    expect(api.settings.hospitalInfo.roleUsers.lab).toEqual([{ userId: 'l1' }]);
  });
  it('saveHospitalSettings rejects without a hospital and on an empty User ID', async () => {
    mountAll();
    expect(await api.settings.saveHospitalSettings(true)).toBe(false);
    act(() => api.auth.setCurrentRole({ role: 'admin', hospitalId: 'H1', tabs: [] }));
    await waitFor(() => expect(api.settings.settingsLoaded).toBe(true));
    act(() => api.settings.setRoleUsers('lab', [{ userId: '', name: 'Bob' }]));
    expect(await api.settings.saveHospitalSettings(true)).toBe(false);
    expect(h.upsertSettingsRow).not.toHaveBeenCalled();
  });
  it('saveHospitalSettings upserts the built row and merges __users / __labConfig', async () => {
    h.fetchSettingsRow.mockResolvedValue({ data: { name: 'N' } });
    mountAll();
    act(() => api.auth.setCurrentRole({ role: 'admin', hospitalId: 'H1', tabs: [] }));
    await waitFor(() => expect(api.settings.settingsLoaded).toBe(true));
    let ok; await act(async () => { ok = await api.settings.saveHospitalSettings(true); });
    expect(ok).toBe(true);
    const row = h.upsertSettingsRow.mock.calls[0][0];
    expect(row.hospital_id).toBe('H1');
    expect(row.role_passwords.__labConfig.labMode).toBe('SEPARATE');
    expect(row.role_passwords.__users).toEqual({});
  });
  it('admin auto-save: debounced 1.5s after an edit, not for non-admins, not on the baseline load', async () => {
    h.fetchSettingsRow.mockResolvedValue({ data: { name: 'N' } });
    mountAll();
    act(() => api.auth.setCurrentRole({ role: 'admin', hospitalId: 'H1', tabs: [] }));
    await waitFor(() => expect(api.settings.settingsLoaded).toBe(true));
    await new Promise(r => setTimeout(r, 1700));      // baseline only -> no save
    expect(h.upsertSettingsRow).not.toHaveBeenCalled();
    act(() => api.settings.updateHospitalInfo('name', 'Edited'));
    await new Promise(r => setTimeout(r, 1000));
    expect(h.upsertSettingsRow).not.toHaveBeenCalled(); // still debouncing
    await waitFor(() => expect(h.upsertSettingsRow).toHaveBeenCalledTimes(1), { timeout: 1500 });
    expect(h.upsertSettingsRow.mock.calls[0][0].name).toBe('Edited');
  }, 10000);
  it('never auto-saves over a hospital whose settings row failed to load (defaults must not overwrite)', async () => {
    mountAll(); // fetchSettingsRow -> { data: null } => row missing
    act(() => api.auth.setCurrentRole({ role: 'admin', hospitalId: 'H1', tabs: [] }));
    await waitFor(() => expect(api.settings.settingsLoaded).toBe(true));
    act(() => api.settings.updateHospitalInfo('name', 'A'));
    act(() => api.settings.updateHospitalInfo('name', 'B'));
    await new Promise(r => setTimeout(r, 1800));
    expect(h.upsertSettingsRow).not.toHaveBeenCalled();
  }, 10000);
});

describe('auto-save role gate', () => {
  it('non-admin roles never auto-save', async () => {
    h.fetchSettingsRow.mockResolvedValue({ data: { name: 'N' } });
    mountAll();
    act(() => api.auth.setCurrentRole({ role: 'doctor', hospitalId: 'H1', tabs: [] }));
    await waitFor(() => expect(api.settings.settingsLoaded).toBe(true));
    act(() => api.settings.updateHospitalInfo('name', 'A'));
    act(() => api.settings.updateHospitalInfo('name', 'B'));
    await new Promise(r => setTimeout(r, 1800));
    expect(h.upsertSettingsRow).not.toHaveBeenCalled();
  }, 10000);
});

describe('InventoryProvider', () => {
  it('loads for the hospital, refreshes on realtime, unsubscribes on unmount', async () => {
    const off = vi.fn(); let onChange;
    h.subscribeToInventory.mockImplementation((id, cb) => { onChange = cb; return off; });
    h.listInventory.mockResolvedValueOnce({ data: [{ id: 1, name: 'Para' }] });
    const { unmount } = mountAll();
    act(() => api.auth.setCurrentRole({ role: null, hospitalId: 'H1', tabs: [] }));
    await waitFor(() => expect(api.inv.inventory).toEqual([{ id: 1, name: 'Para' }]));
    h.listInventory.mockResolvedValueOnce({ data: [{ id: 1 }, { id: 2 }] });
    await act(async () => { onChange(); });
    await waitFor(() => expect(api.inv.inventory.length).toBe(2));
    unmount();
    expect(off).toHaveBeenCalled();
  });
  it('setInventory supports functional updates', async () => {
    mountAll();
    act(() => api.inv.setInventory(prev => [...prev, { id: 9 }]));
    expect(api.inv.inventory).toEqual([{ id: 9 }]);
  });
});

describe('PatientsProvider', () => {
  it('fetches + maps rows for the hospital and refetches on realtime events', async () => {
    let onChange;
    h.subscribeToPatients.mockImplementation((id, cb) => { onChange = cb; return vi.fn(); });
    h.listActivePatients.mockResolvedValueOnce({ data: [{ id: 'a', name: 'A' }], error: null });
    mountAll();
    expect(h.listActivePatients).not.toHaveBeenCalled();
    act(() => api.auth.setCurrentRole({ role: null, hospitalId: 'H1', tabs: [] }));
    await waitFor(() => expect(api.patients).toEqual([{ id: 'a', name: 'A' }]));
    expect(h.subscribeToPatients).toHaveBeenCalledWith('H1', expect.any(Function));
    h.listActivePatients.mockResolvedValueOnce({ data: [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }], error: null });
    await act(async () => { await onChange(); });
    await waitFor(() => expect(api.patients.length).toBe(2));
  });
  it('keeps the old list when a refetch errors', async () => {
    h.listActivePatients.mockResolvedValueOnce({ data: [{ id: 'a', name: 'A' }], error: null });
    mountAll();
    act(() => api.auth.setCurrentRole({ role: null, hospitalId: 'H1', tabs: [] }));
    await waitFor(() => expect(api.patients.length).toBe(1));
    h.listActivePatients.mockResolvedValueOnce({ data: null, error: { message: 'x' } });
    await act(async () => { await api.actions.fetchPatients(); });
    expect(api.patients.length).toBe(1);
  });
  it('latestP returns the newest copy from the ref, even from a stale closure', async () => {
    h.listActivePatients.mockResolvedValueOnce({ data: [{ id: 'a', name: 'old' }], error: null });
    mountAll();
    act(() => api.auth.setCurrentRole({ role: null, hospitalId: 'H1', tabs: [] }));
    await waitFor(() => expect(api.patients.length).toBe(1));
    const stale = api.actions.latestP;                  // captured early
    act(() => api.actions.setPatients([{ id: 'a', name: 'new' }]));
    expect(stale({ id: 'a', name: 'old' }).name).toBe('new');
    expect(stale({ id: 'zzz', name: 'q' }).name).toBe('q'); // unknown -> returns input
  });
  it('actions keep a stable identity across list updates (no re-render storm)', async () => {
    mountAll();
    const before = api.actions;
    act(() => api.actions.setPatients([{ id: 1 }]));
    expect(api.actions).toBe(before);
  });
  it('updatePatientInDb logs DB errors without throwing', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    h.updatePatient.mockResolvedValue({ error: { message: 'bad' } });
    mountAll();
    await act(async () => { await api.actions.updatePatientInDb('db1', { status: 'x' }); });
    expect(h.updatePatient).toHaveBeenCalledWith('db1', { status: 'x' });
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
  });
  it('unsubscribes when the hospital changes', async () => {
    const off1 = vi.fn(), off2 = vi.fn();
    h.subscribeToPatients.mockReturnValueOnce(off1).mockReturnValueOnce(off2);
    mountAll();
    act(() => api.auth.setCurrentRole({ role: null, hospitalId: 'H1', tabs: [] }));
    await waitFor(() => expect(h.subscribeToPatients).toHaveBeenCalledTimes(1));
    act(() => api.auth.setCurrentRole({ role: null, hospitalId: 'H2', tabs: [] }));
    await waitFor(() => expect(h.subscribeToPatients).toHaveBeenCalledTimes(2));
    expect(off1).toHaveBeenCalled();
  });
});

describe('Providers composition', () => {
  it('renders children with every context available', () => {
    function All() { useAuth(); useHospitalSettings(); useInventory(); usePatients(); usePatientActions(); return <div>ok</div>; }
    render(<Providers><All /></Providers>);
    expect(screen.getByText('ok')).toBeTruthy();
  });
});
