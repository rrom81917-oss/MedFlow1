// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor, act } from '@testing-library/react';

const h = vi.hoisted(() => ({ listActivePatients: vi.fn(), updatePatient: vi.fn(), fetchSettingsRow: vi.fn() }));
vi.mock('../../../services/supabase/settingsRepo', () => ({ fetchSettingsRow: h.fetchSettingsRow, upsertSettingsRow: vi.fn() }));
vi.mock('../../../services/supabase/patientRepo', () => ({ listActivePatients: h.listActivePatients, subscribeToPatients: vi.fn(() => () => {}), updatePatient: h.updatePatient }));
vi.mock('../../../services/supabase/inventoryRepo', () => ({ listInventory: vi.fn().mockResolvedValue({ data: [] }), subscribeToInventory: vi.fn(() => () => {}) }));
vi.mock('../../../services/supabase/mappers/patientMapper', () => ({ mapDbPatientToUi: (r) => r }));

import { Providers } from '../../../app/Providers';
import { useAuth, useWorkspace } from '../../../providers';
import { NursingPage } from '..';

let auth, ws;
const Probe = () => { auth = useAuth(); ws = useWorkspace(); return null; };
const SETTINGS = {
  name: 'CHC', wards: [{ name: 'Male Ward', capacity: 10 }, { name: 'Female Ward', capacity: 6 }], role_passwords: {},
  departments: [{ name: 'Medicine', active: true, doctors: [{ name: 'Dr Duty', sign: '' }] }],
};
const mount = async (Page, patients) => {
  h.listActivePatients.mockResolvedValue({ data: patients, error: null });
  h.fetchSettingsRow.mockResolvedValue({ data: SETTINGS });
  render(<Providers><Probe /><Page activeTab="x" /></Providers>);
  act(() => auth.setCurrentRole({ role: 'nursing', hospitalId: 'H1', userName: 'Nurse', tabs: [] }));
};
const opd = (over = {}) => ({ id: 'p1', dbId: 'db1', uhid: 'U1', name: 'Ramesh', age: 40, gender: 'male', status: 'Nursing', department: 'Medicine', visitType: 'OPD', ...over });
beforeEach(() => { h.updatePatient.mockResolvedValue({ error: null }); });
afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe('NursingPage', () => {
  it('lists only patients at the Nursing station and supports search', async () => {
    await mount(NursingPage, [opd(), opd({ id: 'p2', dbId: 'db2', name: 'Suresh', uhid: 'U2' }), opd({ id: 'p3', dbId: 'db3', name: 'Elsewhere', status: 'Doctor' })]);
    await screen.findByText('Ramesh');
    expect(screen.getByText('Suresh')).toBeTruthy();
    expect(screen.queryByText('Elsewhere')).toBeNull();
    fireEvent.change(screen.getByPlaceholderText('Search by UHID or patient name...'), { target: { value: 'sures' } });
    await waitFor(() => expect(screen.queryByText('Ramesh')).toBeNull());
  });

  it('shows the empty state when nobody is waiting', async () => {
    await mount(NursingPage, []);
    expect(await screen.findByText('No patients currently at the Nursing station.'.replace('station', 'Station'))).toBeTruthy();
  });

  it('Emergency bifurcation (shared workspace state) filters by visit type', async () => {
    await mount(NursingPage, [opd(), opd({ id: 'p2', dbId: 'db2', name: 'Trauma Case', visitType: 'Emergency' })]);
    await screen.findByText('Ramesh');
    act(() => ws.setNursingBifurcation('Emergency'));
    await waitFor(() => expect(screen.queryByText('Ramesh')).toBeNull());
    expect(screen.getByText('Trauma Case')).toBeTruthy();
  });

  it('Send to Doctor: stores the typed vitals, auto-assigns the duty doctor, persists, and the patient leaves the station', async () => {
    await mount(NursingPage, [opd()]);
    await screen.findByText('Ramesh');
    fireEvent.click(screen.getByText(/View Details/));   // expand the card to record vitals
    fireEvent.change(screen.getByPlaceholderText('120/80'), { target: { value: '130/85' } });
    fireEvent.change(screen.getByPlaceholderText('72'), { target: { value: '80' } });
    fireEvent.click(screen.getByText(/Send to Doctor/));
    await waitFor(() => expect(h.updatePatient).toHaveBeenCalledTimes(1));
    const [dbId, patch] = h.updatePatient.mock.calls[0];
    expect(dbId).toBe('db1');
    expect(patch.status).toBe('Doctor');
    expect(patch.vitals).toMatchObject({ bp: '130/85', pulse: '80' });
    expect(patch.assigned_doctor).toBe('Dr Duty');
    await waitFor(() => expect(screen.queryByText('Ramesh')).toBeNull());
  });

  it('keeps a doctor already chosen at reception (selective assignment)', async () => {
    await mount(NursingPage, [opd({ assignedDoctor: 'Dr Chosen' })]);
    await screen.findByText('Ramesh');
    fireEvent.click(screen.getByText(/Send to Doctor/));
    await waitFor(() => expect(h.updatePatient).toHaveBeenCalled());
    expect(h.updatePatient.mock.calls[0][1].assigned_doctor).toBe('Dr Chosen');
  });

  it('with no vitals typed, falls back to normal default vitals', async () => {
    await mount(NursingPage, [opd()]);
    await screen.findByText('Ramesh');
    fireEvent.click(screen.getByText(/Send to Doctor/));
    await waitFor(() => expect(h.updatePatient).toHaveBeenCalled());
    expect(h.updatePatient.mock.calls[0][1].vitals).toEqual({ bp: '120/80', pulse: '78', temp: '98.6', spo2: '98' });
  });
});
