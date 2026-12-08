// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor, act } from '@testing-library/react';

const h = vi.hoisted(() => ({ listActivePatients: vi.fn(), updatePatient: vi.fn(), deletePatientRow: vi.fn(), fetchSettingsRow: vi.fn() }));
vi.mock('../../../services/supabase/settingsRepo', () => ({ fetchSettingsRow: h.fetchSettingsRow, upsertSettingsRow: vi.fn() }));
vi.mock('../../../services/supabase/patientRepo', () => ({
  listActivePatients: h.listActivePatients, subscribeToPatients: vi.fn(() => () => {}), updatePatient: h.updatePatient, deletePatientRow: h.deletePatientRow,
}));
vi.mock('../../../services/supabase/inventoryRepo', () => ({ listInventory: vi.fn().mockResolvedValue({ data: [] }), subscribeToInventory: vi.fn(() => () => {}) }));
vi.mock('../../../services/supabase/mappers/patientMapper', () => ({ mapDbPatientToUi: (r) => r }));
vi.mock('html2pdf.js', () => ({ default: () => ({}) }));

import { Providers } from '../../../app/Providers';
import { useAuth } from '../../../providers';
import { ReviewPage } from '..';

const rev = (over = {}) => ({ id: 'p1', dbId: 'db1', uhid: 'U1', name: 'Ramesh', status: 'Review', department: 'Medicine', assignedDoctor: 'Dr A',
  diagnoses: ['Fever'], prescriptions: [{ id: 'm1', name: 'Paracetamol', dosage: '1-0-1', duration: '3 days' }], ...over });
let auth;
const Probe = () => { auth = useAuth(); return null; };
const Harness = () => <ReviewPage activeTab="review" />;
const mount = async (patients, role = { role: 'review', hospitalId: 'H1', userName: 'MO', tabs: ['review'] }, settings = { name: 'CHC', role_passwords: {} }) => {
  h.listActivePatients.mockResolvedValue({ data: patients, error: null });
  h.fetchSettingsRow.mockResolvedValue({ data: settings });
  render(<Providers><Probe /><Harness /></Providers>);
  act(() => auth.setCurrentRole(role));
};

beforeEach(() => { h.updatePatient.mockResolvedValue({ error: null }); h.deletePatientRow.mockResolvedValue({ error: null }); });
afterEach(() => { cleanup(); vi.clearAllMocks(); vi.restoreAllMocks(); });

describe('ReviewPage (feature module)', () => {
  it('lists only patients in Review status', async () => {
    await mount([rev(), rev({ id: 'p2', dbId: 'db2', name: 'Other', status: 'Doctor' })]);
    await screen.findByText('Ramesh');
    expect(screen.queryByText('Other')).toBeNull();
  });

  it('when the ONLY review patient is an admitted one with an uncleared bill, the page shows the empty state', async () => {
    await mount([rev({ admittedAt: 1, name: 'Admitted', billing: { items: [], payments: [], discount: 0, cleared: false } })]);
    expect(await screen.findByText('No patients pending final review.')).toBeTruthy();
    expect(screen.queryByText('Admitted')).toBeNull();
  });
  it('indoor bill not required -> admitted patient is shown even if the bill is uncleared', async () => {
    await mount([rev({ admittedAt: 1, name: 'Admitted' })], undefined, { name: 'CHC', role_passwords: { __labConfig: { indoorBillRequired: false } } });
    await screen.findByText('Admitted');
  });
  // Pre-existing quirk carried over unchanged from App.jsx: reviewBillOk() is applied to the empty-state check only, not to the
  // rendered list, so with several Review patients an uncleared admitted one is still listed. Probably meant to hide it; behaviour change -> later.
  it.todo('an admitted patient with an uncleared bill should be hidden from the list consistently (not only from the empty-state check)');

  it('a logged-in doctor only sees their own patients', async () => {
    await mount([rev({ name: 'Mine', assignedDoctor: 'Dr A' }), rev({ id: 'p2', dbId: 'db2', name: 'Theirs', assignedDoctor: 'Dr B' })],
      { role: 'doctor', doctorName: 'Dr A', hospitalId: 'H1', tabs: ['review'] });
    await screen.findByText('Mine');
    expect(screen.queryByText('Theirs')).toBeNull();
  });

  it('search filters by name / UHID', async () => {
    await mount([rev(), rev({ id: 'p2', dbId: 'db2', name: 'Suresh', uhid: 'U2' })]);
    await screen.findByText('Ramesh');
    fireEvent.change(screen.getByPlaceholderText('Search by UHID or patient name...'), { target: { value: 'sures' } });
    await waitFor(() => expect(screen.queryByText('Ramesh')).toBeNull());
    expect(screen.getByText('Suresh')).toBeTruthy();
  });

  it('Mark Discharged persists the status and leaves the list', async () => {
    await mount([rev()]);
    await screen.findByText('Ramesh');
    fireEvent.click(screen.getByText(/Mark Discharged/));
    await waitFor(() => expect(h.updatePatient).toHaveBeenCalledWith('db1', { status: 'Discharged', lab_status: undefined }));
    await waitFor(() => expect(screen.queryByText('Ramesh')).toBeNull());
  });

  it('discharging with pending lab keeps lab pending and shows a toast', async () => {
    await mount([rev({ investigationsOrdered: ['CBC'], completedTests: [], labStatus: 'Completed' })]);
    await screen.findByText('Ramesh');
    fireEvent.click(screen.getByText(/Mark Discharged/));
    await waitFor(() => expect(h.updatePatient).toHaveBeenCalledWith('db1', { status: 'Discharged', lab_status: 'Pending' }));
    expect(await screen.findByText(/lab investigations are still pending/)).toBeTruthy();
  });

  it('Edit opens the review modal, saving writes diagnoses/prescriptions, drops blank medicines and closes the modal', async () => {
    await mount([rev()]);
    await screen.findByText('Ramesh');
    fireEvent.click(screen.getByText(/^.*Edit.*$/, { selector: 'button' }));
    const modalMed = await screen.findByDisplayValue('Paracetamol');
    fireEvent.change(modalMed, { target: { value: 'Paracetamol 650' } });
    fireEvent.click(screen.getByText('Save Changes'));
    await waitFor(() => expect(h.updatePatient).toHaveBeenCalled());
    const [dbId, patch] = h.updatePatient.mock.calls[0];
    expect(dbId).toBe('db1');
    expect(patch.diagnoses).toEqual(['Fever']);
    expect(patch.prescriptions.map((m) => m.name)).toEqual(['Paracetamol 650']);
    expect(await screen.findByText('Changes saved.')).toBeTruthy();
    await waitFor(() => expect(screen.queryByText('Save Changes')).toBeNull());
  });

  it('Delete asks for confirmation; confirmed deletes in the DB and removes the patient', async () => {
    const confirm = vi.spyOn(window, 'confirm');
    await mount([rev()]);
    await screen.findByText('Ramesh');
    confirm.mockReturnValueOnce(false);
    fireEvent.click(screen.getByTitle('Delete patient'));
    expect(h.deletePatientRow).not.toHaveBeenCalled();
    confirm.mockReturnValueOnce(true);
    fireEvent.click(screen.getByTitle('Delete patient'));
    await waitFor(() => expect(h.deletePatientRow).toHaveBeenCalledWith('db1'));
    await waitFor(() => expect(screen.queryByText('Ramesh')).toBeNull());
  });
});
