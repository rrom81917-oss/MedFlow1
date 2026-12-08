// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor, act, within } from '@testing-library/react';

const h = vi.hoisted(() => ({
  listActivePatients: vi.fn(), updatePatient: vi.fn(), insertPatient: vi.fn(), findLastUhidWithPrefix: vi.fn(),
  searchPatientByUhidOrName: vi.fn(), searchPatientsForDesk: vi.fn(), fetchSettingsRow: vi.fn(),
}));
vi.mock('../../../services/supabase/settingsRepo', () => ({ fetchSettingsRow: h.fetchSettingsRow, upsertSettingsRow: vi.fn() }));
vi.mock('../../../services/supabase/patientRepo', () => ({
  listActivePatients: h.listActivePatients, subscribeToPatients: vi.fn(() => () => {}), updatePatient: h.updatePatient,
  insertPatient: h.insertPatient, findLastUhidWithPrefix: h.findLastUhidWithPrefix, searchPatientByUhidOrName: h.searchPatientByUhidOrName, searchPatientsForDesk: h.searchPatientsForDesk,
  listLabBillRows: vi.fn().mockResolvedValue({ data: [], error: null }), deletePatientRow: vi.fn(),
}));
vi.mock('../../../services/supabase/inventoryRepo', () => ({ listInventory: vi.fn().mockResolvedValue({ data: [] }), subscribeToInventory: vi.fn(() => () => {}) }));
vi.mock('../../../services/supabase/mappers/patientMapper', () => ({ mapDbPatientToUi: (r) => r }));
vi.mock('../../../services/supabase/storageService', () => ({ uploadImageToStorage: vi.fn() }));
vi.mock('html2pdf.js', () => ({ default: () => ({}) }));
vi.mock('../../../lib/bridgeApi', () => ({ bridgeFetch: vi.fn().mockResolvedValue({ items: [] }) }));
vi.mock('../../../components/AbhaRegistrationWidget', () => ({ default: () => null }));

import { Providers } from '../../../app/Providers';
import { useAuth, useWorkspace, usePatients } from '../../../providers';
import { ReceptionPage } from '..';

let auth, ws, pats;
const Probe = () => { auth = useAuth(); ws = useWorkspace(); pats = usePatients(); return null; };
const YEAR = new Date().getFullYear();
const SETTINGS = { name: 'CHC', wards: [{ name: 'Male Ward', capacity: 10 }], role_passwords: {}, departments: [{ name: 'General Medicine', active: true, doctors: [{ name: 'Dr Duty', sign: '' }] }] };
const opd = (over = {}) => ({ id: 'p1', dbId: 'db1', uhid: `CHCD/${YEAR}/003001`, name: 'Ramesh', age: '40y', gender: 'male', status: 'Nursing', department: 'General Medicine', visitType: 'OPD', ...over });
const mount = async (patients = [], subTab = 'opd') => {
  h.listActivePatients.mockResolvedValue({ data: patients, error: null });
  h.fetchSettingsRow.mockResolvedValue({ data: SETTINGS });
  render(<Providers><Probe /><ReceptionPage activeTab="reception" /></Providers>);
  act(() => auth.setCurrentRole({ role: 'reception', hospitalId: 'H1', userName: 'Rita', tabs: ['reception'] }));
  if (subTab) act(() => ws.setReceptionSubTab(subTab));
  await waitFor(() => expect(pats.length).toBe(patients.length));
};

beforeEach(() => {
  h.updatePatient.mockResolvedValue({ error: null });
  h.findLastUhidWithPrefix.mockResolvedValue({ data: [], error: null });
  h.searchPatientByUhidOrName.mockResolvedValue({ data: [], error: null });
  h.insertPatient.mockImplementation(async (row) => ({ data: { id: 'new1', dbId: 'dbn', age: row.age, ...row, name: row.name, visitType: row.visit_type, status: row.status, department: row.department }, error: null }));
});
afterEach(() => { cleanup(); vi.clearAllMocks(); });


describe('Desk Reception - OPD', () => {
  it('Pt list shows only patients waiting at Reception; Nursing/Doctor patients are hidden', async () => {
    await mount([opd({ status: 'Reception', name: 'Waiting' }), opd({ id: 'p2', dbId: 'db2', status: 'Nursing', name: 'AtNursing' }), opd({ id: 'p3', dbId: 'db3', status: 'Doctor', name: 'AtDoctor' })]);
    await screen.findByText('Waiting');
    expect(screen.queryByText('AtNursing')).toBeNull();
    expect(screen.queryByText('AtDoctor')).toBeNull();
  });

  it('Send to Nursing is optimistic: row leaves the Pt list and Supabase gets status Nursing', async () => {
    await mount([opd({ status: 'Reception', name: 'Waiting' })]);
    await screen.findByText('Waiting');
    fireEvent.click(screen.getByRole('button', { name: /^Nursing/ }));
    await waitFor(() => expect(screen.queryByText('Waiting')).toBeNull());
    expect(h.updatePatient).toHaveBeenCalledWith('db1', { status: 'Nursing' });
  });

  it('Send to Nursing rolls back when Supabase fails', async () => {
    h.updatePatient.mockResolvedValue({ error: { message: 'boom' } });
    await mount([opd({ status: 'Reception', name: 'Waiting' })]);
    await screen.findByText('Waiting');
    fireEvent.click(screen.getByRole('button', { name: /^Nursing/ }));
    await waitFor(() => expect(h.updatePatient).toHaveBeenCalled());
    await screen.findByText('Waiting');
  });

  it('New Regi inserts with status Reception and shows the patient in the Pt list', async () => {
    await mount([]);
    fireEvent.change(screen.getByPlaceholderText('e.g., Rajesh Sharma'), { target: { value: 'New Guy' } });
    fireEvent.change(screen.getByPlaceholderText('Years'), { target: { value: '33' } });
    fireEvent.change(screen.getByPlaceholderText('Brief occupation...'), { target: { value: 'Farmer' } });
    fireEvent.submit(screen.getByRole('button', { name: /Register Patient/ }).closest('form'));
    await waitFor(() => expect(h.insertPatient).toHaveBeenCalled());
    expect(h.insertPatient.mock.calls[0][0]).toMatchObject({ status: 'Reception', visit_type: 'OPD', name: 'New Guy', age: '33y' });
    await waitFor(() => expect(screen.getAllByText('New Guy').length).toBeGreaterThan(0));
  });

  it('Follow up: selecting a returning patient auto-fills the form and submit puts them back in the Pt list', async () => {
    const old = opd({ id: 'old1', dbId: 'dbo', status: 'Discharged', name: 'Returning', contact: '99999', address: 'Dhunsol', occupation: 'Teacher', diagnoses: ['Fever'] });
    h.searchPatientsForDesk.mockResolvedValue({ data: [old], error: null });
    await mount([]);
    fireEvent.click(screen.getByRole('button', { name: /Follow up/ }));
    fireEvent.change(screen.getByPlaceholderText(/Name, UHID/), { target: { value: 'Return' } });
    fireEvent.click(await screen.findByText('Returning', {}, { timeout: 2000 }));
    expect(screen.getByDisplayValue('Dhunsol')).toBeTruthy();   // auto-filled
    expect(screen.getByDisplayValue('Teacher')).toBeTruthy();
    fireEvent.submit(screen.getByRole('button', { name: /Register Follow-up/ }).closest('form'));
    await waitFor(() => expect(h.updatePatient).toHaveBeenCalled());
    expect(h.updatePatient.mock.calls[0][1]).toMatchObject({ status: 'Reception', visit_type: 'OPD' });
  });

  it('Emergency Desk defaults to RED triage and Emergency visit type', async () => {
    await mount([], 'emergency');
    expect(screen.getByRole('button', { name: 'RED' }).className).toContain('bg-red-600');
    expect(screen.queryByRole('button', { name: 'GREEN' })).toBeNull();
  });
});
