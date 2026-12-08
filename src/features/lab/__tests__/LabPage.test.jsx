// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor, act } from '@testing-library/react';

const h = vi.hoisted(() => ({ listActivePatients: vi.fn(), updatePatient: vi.fn() }));
vi.mock('../../../services/supabase/settingsRepo', () => ({ fetchSettingsRow: vi.fn().mockResolvedValue({ data: { name: 'CHC', role_passwords: {} } }), upsertSettingsRow: vi.fn() }));
vi.mock('../../../services/supabase/patientRepo', () => ({
  listActivePatients: h.listActivePatients, subscribeToPatients: vi.fn(() => () => {}), updatePatient: h.updatePatient,
  listLabBillRows: vi.fn().mockResolvedValue({ data: [], error: null }),
  insertPatient: vi.fn(), findLastUhidWithPrefix: vi.fn().mockResolvedValue({ data: [] }), insertLabOrders: vi.fn().mockResolvedValue({ error: null }),
}));
vi.mock('../../../services/supabase/labRepo', () => ({
  listLabTests: vi.fn().mockResolvedValue({ data: [], error: null }), upsertLabTest: vi.fn().mockResolvedValue({ error: null }),
  searchPatientsForLab: vi.fn().mockResolvedValue({ data: [], error: null }), updateLabOrderStatus: vi.fn().mockResolvedValue({ error: null }),
}));
vi.mock('../../../services/supabase/inventoryRepo', () => ({ listInventory: vi.fn().mockResolvedValue({ data: [] }), subscribeToInventory: vi.fn(() => () => {}) }));
vi.mock('../../../services/supabase/mappers/patientMapper', () => ({ mapDbPatientToUi: (r) => r }));
vi.mock('../../../services/supabase/storageService', () => ({ uploadImageToStorage: vi.fn() }));

import { Providers } from '../../../app/Providers';
import { useAuth, useWorkspace } from '../../../providers';
import { LabPage } from '..';
import { splitRef, flagValue, getLabCounts } from '../../../domain/labQueue';
import { parseAnalyzerText, valueForParam } from '../analyzer';

const lab = (over = {}) => ({ id: 'p1', dbId: 'db1', uhid: 'U1', name: 'Ramesh', age: '25y', gender: 'male', status: 'Lab', labStatus: 'Pending', department: 'Medicine', investigationsOrdered: ['CBC'], completedTests: [], ...over });
let auth, ws;
const Probe = () => { auth = useAuth(); ws = useWorkspace(); return null; };
const mount = async (patients, initialFilter = 'All') => {
  h.listActivePatients.mockResolvedValue({ data: patients, error: null });
  render(<Providers><Probe /><LabPage activeTab="lab" /></Providers>);
  act(() => auth.setCurrentRole({ role: 'lab', hospitalId: 'H1', userName: 'Lab Tech', tabs: ['lab'] }));
  if (initialFilter !== 'All') act(() => ws.setLabCategoryFilter(initialFilter));
};
const fill = (id, value) => fireEvent.change(document.getElementById(id), { target: { value } });

beforeEach(() => { h.updatePatient.mockResolvedValue({ error: null }); localStorage.clear(); });
afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe('Laboratory Desk', () => {
  it('Routine tab lists pending OPD orders, hides completed ones; urgent orders live in the Urgent tab', async () => {
    await mount([lab(), lab({ id: 'p2', dbId: 'db2', name: 'Done', labStatus: 'Completed' }), lab({ id: 'p3', dbId: 'db3', name: 'Stat Case', labPriority: 'Urgent' })]);
    await screen.findByText('Ramesh');
    expect(screen.queryByText('Done')).toBeNull();
    expect(screen.queryByText('Stat Case')).toBeNull();
    fireEvent.click(screen.getByRole('tab', { name: /Urgent/ }));
    expect(await screen.findByText('Stat Case')).toBeTruthy();
    expect(screen.queryByText('Ramesh')).toBeNull();
  });

  it('results are locked until Accept; accept persists lab_triage; finalize stores values and returns the patient to the doctor', async () => {
    await mount([lab()]);
    await screen.findByText('Ramesh');
    expect(screen.queryByText(/View Details/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Accept' }));
    await waitFor(() => expect(h.updatePatient).toHaveBeenCalledTimes(1));
    expect(h.updatePatient.mock.calls[0][1].lab_triage.CBC).toMatchObject({ status: 'accepted', by: 'Lab Tech' });
    fireEvent.click(await screen.findByText(/View Details/));
    fill('lab-val-p1-0-0', '13.5');
    fireEvent.click(screen.getByText('Save & Finalize Report'));
    await waitFor(() => expect(h.updatePatient).toHaveBeenCalledTimes(2));
    const [dbId, patch] = h.updatePatient.mock.calls[1];
    expect(dbId).toBe('db1');
    expect(patch.lab_results).toContain('DIAGNOSTIC LAB');
    expect(patch.lab_results).toContain('CBC [Hemoglobin (Hb): 13.5');
    expect(patch).toMatchObject({ status: 'Doctor', lab_status: 'Completed', completed_tests: ['CBC'] });
  });

  it('Reject asks for a reason, records it, and clears the test from the queue', async () => {
    await mount([lab()]);
    await screen.findByText('Ramesh');
    fireEvent.click(screen.getByRole('button', { name: 'Reject' }));
    expect(screen.getByRole('button', { name: 'Confirm Reject' }).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Machine Down' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirm Reject' }));
    await waitFor(() => expect(h.updatePatient).toHaveBeenCalledTimes(1));
    const patch = h.updatePatient.mock.calls[0][1];
    expect(patch.lab_triage.CBC).toMatchObject({ status: 'rejected', reason: 'Machine Down' });
    expect(patch.lab_results).toContain('CBC: REJECTED by Lab (Machine Down)');
    expect(patch).toMatchObject({ completed_tests: ['CBC'], lab_status: 'Completed', status: 'Doctor' });
    await waitFor(() => expect(screen.queryByText('Ramesh')).toBeNull());
  });

  it('a failed save rolls the optimistic change back', async () => {
    h.updatePatient.mockResolvedValue({ error: { message: 'offline' } });
    await mount([lab()]);
    await screen.findByText('Ramesh');
    fireEvent.click(screen.getByRole('button', { name: 'Accept' }));
    await waitFor(() => expect(h.updatePatient).toHaveBeenCalled());
    await waitFor(() => expect(screen.getByRole('button', { name: 'Accept' })).toBeTruthy());
    expect(screen.queryByText(/View Details/)).toBeNull();
  });

  it('IPD tab shows ward, bed and sample status, and searches by bed number', async () => {
    await mount([
      lab({ id: 'a', dbId: 'dba', name: 'Ward Pt', status: 'IPD', ward: 'Male Ward', bedNo: '12', labSample: { collected: true, at: '2026-12-06T08:30:00Z', by: 'Sister A' } }),
      lab({ id: 'b', dbId: 'dbb', name: 'Other Pt', status: 'IPD', ward: 'Female Ward', bedNo: '3' }),
    ]);
    fireEvent.click(await screen.findByRole('tab', { name: /IPD/ }));
    await screen.findByText('Ward Pt');
    expect(screen.getByText(/Sample Collected & Sent to Lab/)).toBeTruthy();
    fireEvent.change(screen.getByPlaceholderText(/Ward \/ Bed/), { target: { value: '12' } });
    await waitFor(() => expect(screen.queryByText('Other Pt')).toBeNull());
  });

  it('Blood Bank filter still shows pending demands and "Mark as Issued" persists', async () => {
    await mount([lab({ investigationsOrdered: [], bloodRequests: [{ id: 'r1', component: 'PRBC', units: '2', bloodGroup: 'O+', status: 'Pending' }] })], 'Blood Bank');
    await screen.findByText(/Pending Demands \(1\)/);
    fireEvent.click(screen.getByText('Mark as Issued'));
    await waitFor(() => expect(h.updatePatient).toHaveBeenCalled());
    expect(h.updatePatient.mock.calls[0][1].blood_requests[0]).toMatchObject({ id: 'r1', status: 'Issued', issuedBy: 'Lab Tech' });
  });
});

describe('lab helpers', () => {
  it('picks the gender-specific reference range and unit', () => {
    const ref = '12-16 g/dL (F), 13-17 g/dL (M)';
    expect(splitRef(ref, 'male')).toEqual({ text: '13-17 g/dL', unit: 'g/dL' });
    expect(splitRef(ref, 'Female')).toEqual({ text: '12-16 g/dL', unit: 'g/dL' });
    expect(flagValue('10', '13-17 g/dL')).toBe('L');
    expect(flagValue('15', '13-17 g/dL')).toBe('');
  });
  it('counts unique active patients per queue', () => {
    const c = getLabCounts([lab(), lab({ id: 'u', labPriority: 'Urgent', status: 'IPD' })]);
    expect(c).toMatchObject({ routine: 1, urgent: 1, ipd: 1, active: 2 });
  });
  it('parses ASTM / plain analyzer text and maps codes to result fields', () => {
    const parsed = parseAnalyzerText('R|1|^^^HGB|13.5|g/dL\nWBC: 7.2\nPLT,250');
    expect(valueForParam(parsed, 'Hemoglobin (Hb)')).toBe('13.5');
    expect(valueForParam(parsed, 'WBC Count')).toBe('7.2');
    expect(valueForParam(parsed, 'Platelet Count')).toBe('250');
  });
});
