// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor, act } from '@testing-library/react';

const h = vi.hoisted(() => ({ fetchSettingsRow: vi.fn(), upsertSettingsRow: vi.fn() }));
vi.mock('../../../services/supabase/settingsRepo', () => ({ fetchSettingsRow: h.fetchSettingsRow, upsertSettingsRow: h.upsertSettingsRow }));
vi.mock('../../../services/supabase/patientRepo', () => ({
  listActivePatients: vi.fn().mockResolvedValue({ data: [{ id: 'p1', name: 'P', status: 'IPD', ward: 'Male Ward' }], error: null }),
  subscribeToPatients: vi.fn(() => () => {}), updatePatient: vi.fn(),
}));
vi.mock('../../../services/supabase/inventoryRepo', () => ({ listInventory: vi.fn().mockResolvedValue({ data: [] }), subscribeToInventory: vi.fn(() => () => {}) }));
vi.mock('../../../services/supabase/mappers/patientMapper', () => ({ mapDbPatientToUi: (r) => r }));

import { Providers } from '../../../app/Providers';
import { useAuth, useHospitalSettings } from '../../../providers';
import { SettingsPage } from '..';

let api;
const Probe = () => { api = { ...useHospitalSettings(), ...useAuth() }; return null; };
const mount = async () => {
  render(<Providers><Probe /><SettingsPage /></Providers>);
  act(() => api.setCurrentRole({ role: 'admin', hospitalId: 'H1', tabs: [] }));
  await waitFor(() => expect(api.settingsLoaded).toBe(true));
};

beforeEach(() => {
  h.fetchSettingsRow.mockResolvedValue({ data: { name: 'CHC Test', wards: [{ name: 'Male Ward', capacity: 10 }], role_passwords: {} } });
  h.upsertSettingsRow.mockResolvedValue({ error: null });
});
afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe('SettingsPage (feature module)', () => {
  it('shows the loaded hospital name and writes edits back to the provider', async () => {
    await mount();
    const input = screen.getByDisplayValue('CHC Test');
    fireEvent.change(input, { target: { value: 'Renamed CHC' } });
    expect(api.hospitalInfo.name).toBe('Renamed CHC');
  });

  it('adds a ward (name + beds) using page-local form state, and clears the form', async () => {
    await mount();
    fireEvent.change(screen.getByPlaceholderText('Ward name (e.g., Male Ward)'), { target: { value: 'Female Ward' } });
    fireEvent.change(screen.getByPlaceholderText('Total beds'), { target: { value: '8' } });
    fireEvent.click(screen.getByText('+ Add Ward'));
    expect(api.hospitalInfo.wards).toEqual([{ name: 'Male Ward', capacity: 10 }, { name: 'Female Ward', capacity: 8 }]);
    expect(screen.getByPlaceholderText('Ward name (e.g., Male Ward)').value).toBe('');
  });

  it('ignores a ward with no name or zero beds', async () => {
    await mount();
    fireEvent.click(screen.getByText('+ Add Ward'));
    fireEvent.change(screen.getByPlaceholderText('Ward name (e.g., Male Ward)'), { target: { value: 'X' } });
    fireEvent.change(screen.getByPlaceholderText('Total beds'), { target: { value: '0' } });
    fireEvent.click(screen.getByText('+ Add Ward'));
    expect(api.hospitalInfo.wards.length).toBe(1);
  });

  it('shows ward occupancy from the live patient list (IPD patients in the ward)', async () => {
    await mount();
    await waitFor(() => expect(screen.getAllByText(/Male Ward/).length).toBeGreaterThan(0));
    expect(document.body.textContent).toMatch(/1\s*\/\s*10|Occupied:?\s*1|1 occupied/i);
  });

  it('adds a lab and rejects a duplicate (case-insensitive)', async () => {
    await mount();
    const ph = screen.getByPlaceholderText('Lab name (e.g., Pathology Lab)');
    fireEvent.change(ph, { target: { value: 'Pathology Lab' } });
    fireEvent.click(screen.getByText('+ Add Lab'));
    expect(api.hospitalInfo.labs).toEqual([{ name: 'Pathology Lab', category: 'All' }]);
    fireEvent.change(screen.getByPlaceholderText('Lab name (e.g., Pathology Lab)'), { target: { value: 'pathology lab' } });
    fireEvent.click(screen.getByText('+ Add Lab'));
    expect(api.hospitalInfo.labs.length).toBe(1);
  });

  it('Save Settings upserts through the provider', async () => {
    await mount();
    await act(async () => { fireEvent.click(screen.getAllByText('Save Settings').pop()); });
    await waitFor(() => expect(h.upsertSettingsRow).toHaveBeenCalled());
    expect(h.upsertSettingsRow.mock.calls[0][0]).toMatchObject({ hospital_id: 'H1', name: 'CHC Test' });
  });
});
