// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor, act, within } from '@testing-library/react';

const h = vi.hoisted(() => ({
  listActivePatients: vi.fn(), updatePatient: vi.fn(), insertPatient: vi.fn(), findLastUhidWithPrefix: vi.fn(),
  searchPatientByUhidOrName: vi.fn(), fetchSettingsRow: vi.fn(),
}));
vi.mock('../../../services/supabase/settingsRepo', () => ({ fetchSettingsRow: h.fetchSettingsRow, upsertSettingsRow: vi.fn() }));
vi.mock('../../../services/supabase/patientRepo', () => ({
  listActivePatients: h.listActivePatients, subscribeToPatients: vi.fn(() => () => {}), updatePatient: h.updatePatient,
  insertPatient: h.insertPatient, findLastUhidWithPrefix: h.findLastUhidWithPrefix, searchPatientByUhidOrName: h.searchPatientByUhidOrName,
  listLabBillRows: vi.fn().mockResolvedValue({ data: [], error: null }), deletePatientRow: vi.fn(),
}));
vi.mock('../../../services/supabase/inventoryRepo', () => ({ listInventory: vi.fn().mockResolvedValue({ data: [] }), subscribeToInventory: vi.fn(() => () => {}) }));
vi.mock('../../../services/supabase/mappers/patientMapper', () => ({ mapDbPatientToUi: (r) => r }));
vi.mock('../../../services/supabase/storageService', () => ({ uploadImageToStorage: vi.fn() }));
vi.mock('html2pdf.js', () => ({ default: () => ({}) }));
vi.mock('../../../lib/bridgeApi', () => ({ bridgeFetch: vi.fn() }));
vi.mock('../../../components/AbhaRegistrationWidget', () => ({ default: () => null }));

import { Providers } from '../../../app/Providers';
import { useAuth, useWorkspace, usePatients } from '../../../providers';
import { ReceptionPage } from '..';

let auth, ws, pats;
const Probe = () => { auth = useAuth(); ws = useWorkspace(); pats = usePatients(); return null; };
const YEAR = new Date().getFullYear();
const SETTINGS = { name: 'CHC', wards: [{ name: 'Male Ward', capacity: 10 }], role_passwords: {}, departments: [{ name: 'General Medicine', active: true, doctors: [{ name: 'Dr Duty', sign: '' }] }] };
const opd = (over = {}) => ({ id: 'p1', dbId: 'db1', uhid: `CHCD/${YEAR}/003001`, name: 'Ramesh', age: '40y', gender: 'male', status: 'Nursing', department: 'General Medicine', visitType: 'OPD', ...over });
const mount = async (patients = [], subTab) => {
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


describe('Admission Desk', () => {
  const adm = (over = {}) => opd({ status: 'Admission', name: 'To Admit', diagnoses: ['Pneumonia'], assignedDoctor: 'Dr Duty', ...over });

  it('lists only patients awaiting admission formalities', async () => {
    await mount([adm(), opd({ id: 'p2', dbId: 'db2', name: 'Not Admission', status: 'Doctor' })], 'admission');
    expect(await screen.findByText('To Admit', { exact: false })).toBeTruthy();
    expect(screen.queryByText('Not Admission')).toBeNull();
  });

  it('assign ward -> Confirm Admission moves the patient to IPD with ward + doctor and persists it', async () => {
    await mount([adm()], 'admission');
    fireEvent.click(await screen.findByText(/Complete Admission/));
    const confirm = await screen.findByText('Confirm Admission');
    expect(confirm.disabled).toBe(true);                       // no ward chosen yet
    fireEvent.click(screen.getByText(/Male Ward/, { selector: 'button *, button' }));
    await waitFor(() => expect(confirm.disabled).toBe(false));
    fireEvent.click(confirm);
    await waitFor(() => expect(h.updatePatient).toHaveBeenCalledTimes(1));
    const [dbId, patch] = h.updatePatient.mock.calls[0];
    expect(dbId).toBe('db1');
    expect(patch).toMatchObject({ status: 'IPD', ward: 'Male Ward', department: 'General Medicine', ipd_department: 'General Medicine', ipd_doctor_name: 'Dr Duty' });
    expect(patch.admitted_at).toBeTruthy();
    await waitFor(() => expect(pats.find((p) => p.id === 'p1').status).toBe('IPD'));
    await waitFor(() => expect(screen.queryByText('Confirm Admission')).toBeNull());      // modal closed
  });

  it('Cancel closes the modal without admitting', async () => {
    await mount([adm()], 'admission');
    fireEvent.click(await screen.findByText(/Complete Admission/));
    fireEvent.click(await screen.findByText('Cancel'));
    await waitFor(() => expect(screen.queryByText('Confirm Admission')).toBeNull());
    expect(h.updatePatient).not.toHaveBeenCalled();
  });
});

describe('Reception sub-tabs split into components (smoke)', () => {
  it('Dashboard and Billing sub-tabs render with patients present, without errors', async () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    await mount([opd(), opd({ id: 'p2', dbId: 'db2', name: 'Admitted', status: 'IPD', admittedAt: 1, ward: 'Male Ward' })]);
    const base = document.body.innerHTML.length;
    for (const tab of ['dashboard', 'billing', 'admission', 'emergency', 'opd']) {
      act(() => ws.setReceptionSubTab(tab));
      expect(document.body.innerHTML.length).toBeGreaterThan(200);
    }
    act(() => ws.setReceptionSubTab('dashboard'));
    const dash = document.body.innerHTML;
    act(() => ws.setReceptionSubTab('billing'));
    expect(document.body.innerHTML).not.toBe(dash);
    expect(base).toBeGreaterThan(200);
    expect(err.mock.calls.filter((a) => /not defined|Cannot read|The above error/.test(String(a[0])))).toEqual([]);
  });
});
