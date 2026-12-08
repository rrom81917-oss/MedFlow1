// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor, act } from '@testing-library/react';

const h = vi.hoisted(() => ({ listActivePatients: vi.fn(), updatePatient: vi.fn(), fetchSettingsRow: vi.fn() }));
vi.mock('../../../services/supabase/settingsRepo', () => ({ fetchSettingsRow: h.fetchSettingsRow, upsertSettingsRow: vi.fn() }));
vi.mock('../../../services/supabase/patientRepo', () => ({ listActivePatients: h.listActivePatients, subscribeToPatients: vi.fn(() => () => {}), updatePatient: h.updatePatient }));
vi.mock('../../../services/supabase/inventoryRepo', () => ({ listInventory: vi.fn().mockResolvedValue({ data: [] }), subscribeToInventory: vi.fn(() => () => {}) }));
vi.mock('../../../services/supabase/mappers/patientMapper', () => ({ mapDbPatientToUi: (r) => r }));

import { Providers } from '../../../app/Providers';
import { useAuth, usePatients } from '../../../providers';
import { IpdWardDesk } from '..';
import { bedLabel, doseSlots, flagVital, ioTotals, medSlots, sortByBed, slotState, dischargeChecklist, labStage } from '../../../domain/ipdNursing';

const SETTINGS = { name: 'CHC', wards: [{ name: 'Male Ward', capacity: 4 }, { name: 'Female Ward', capacity: 6 }], role_passwords: {}, departments: [{ name: 'Medicine', active: true, doctors: [{ name: 'Dr Duty', sign: '' }] }] };
const pt = (over = {}) => ({
  id: 'i1', dbId: 'dbi1', uhid: 'CHCD/2026/000001', name: 'Admitted One', age: '60y', gender: 'male', status: 'IPD', department: 'Medicine', ward: 'Male Ward', bedNo: '2',
  diagnoses: ['Pneumonia'], ipdDoctorName: 'Dr Rao',
  dailyOrders: [{ id: 'd1', label: 'Day 1', meds: [{ id: 'm1', name: 'Inj Ceftriaxone', dosage: '1-0-1', duration: '3 days', given: false }], vitalsLog: [], ioLog: [], advice: [] },
                { id: 'd2', label: 'Day 2', meds: [], vitalsLog: [], ioLog: [], advice: [] }],
  ipdDrugRequests: [], bloodRequests: [], investigationsOrdered: [], completedTests: [], ...over,
});
let auth, pats;
const Probe = () => { auth = useAuth(); pats = usePatients(); return null; };
const mount = async (patients, role = { ward: 'Male Ward' }) => {
  h.listActivePatients.mockResolvedValue({ data: patients, error: null });
  h.fetchSettingsRow.mockResolvedValue({ data: SETTINGS });
  render(<Providers><Probe /><IpdWardDesk /></Providers>);
  act(() => auth.setCurrentRole({ role: 'ipd_ward', hospitalId: 'H1', userName: 'Sister A', tabs: ['ipd_nurse'], ...role }));
};
// a patient name appears in the bed list (h4) and in the workspace summary, so look it up by its list heading
const listed = (name) => screen.findByRole('heading', { level: 4, name });
const tab = (name) => fireEvent.click(screen.getByRole('tab', { name: new RegExp(name) }));

beforeEach(() => { h.updatePatient.mockResolvedValue({ error: null }); localStorage.clear(); });
afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe('IpdWardDesk', () => {
  it('is locked to the ward account: other wards are not listed, beds are in bed order, occupancy shown', async () => {
    await mount([pt({ id: 'a', dbId: 'da', name: 'Zed', bedNo: '10' }), pt({ id: 'b', dbId: 'db', name: 'Amy', bedNo: '2' }), pt({ id: 'c', dbId: 'dc', name: 'Other Ward', ward: 'Female Ward', bedNo: '1' })]);
    await listed('Amy');
    expect(screen.queryByRole('heading', { level: 4, name: 'Other Ward' })).toBeNull();
    const names = screen.getAllByRole('heading', { level: 4 }).map((n) => n.textContent);
    expect(names).toEqual(['Amy', 'Zed']); // Bed-02 before Bed-10, not alphabetical
    expect(screen.getByText(/Occupied: 2 \/ 4 Beds/)).toBeTruthy();
  });

  it('searches by bed number, UHID and name', async () => {
    await mount([pt({ id: 'a', dbId: 'da', name: 'Zed', bedNo: '10' }), pt({ id: 'b', dbId: 'db', name: 'Amy', bedNo: '2', uhid: 'U-AMY' })]);
    await listed('Amy');
    const box = screen.getByPlaceholderText(/Bed No., UHID or patient name/);
    fireEvent.change(box, { target: { value: 'bed-10' } });
    await waitFor(() => expect(screen.queryByRole('heading', { level: 4, name: 'Amy' })).toBeNull());
    fireEvent.change(box, { target: { value: 'u-amy' } });
    expect(await listed('Amy')).toBeTruthy();
    expect(screen.queryByRole('heading', { level: 4, name: 'Zed' })).toBeNull();
  });

  it('Add Reading stores a timestamped reading incl. RBS without inventing defaults, and flags abnormal values', async () => {
    await mount([pt()]);
    await listed('Admitted One');
    fireEvent.change(screen.getByPlaceholderText('BP (120/80)'), { target: { value: '150/95' } });
    fireEvent.change(screen.getByPlaceholderText('SpO2 % (98)'), { target: { value: '92' } });
    fireEvent.change(screen.getByPlaceholderText('RBS mg/dL'), { target: { value: '210' } });
    fireEvent.click(screen.getByText('+ Add Reading'));
    await waitFor(() => expect(h.updatePatient).toHaveBeenCalled());
    const [dbId, patch] = h.updatePatient.mock.calls[0];
    expect(dbId).toBe('dbi1');
    const r = patch.daily_orders[1].vitalsLog[0]; // active day = last day (Day 2)
    expect(r).toMatchObject({ bp: '150/95', spo2: '92', rbs: '210', pulse: '', temp: '', by: 'Sister A', ward: 'Male Ward' });
    expect(r.at).toBeTruthy();
    expect((await screen.findByText('92')).className).toContain('amber');
  });

  it('Add Reading with nothing typed is rejected', async () => {
    await mount([pt()]);
    await listed('Admitted One');
    fireEvent.click(screen.getByText('+ Add Reading'));
    expect(await screen.findByText(/Enter at least one value/)).toBeTruthy();
    expect(h.updatePatient).not.toHaveBeenCalled();
  });

  it('Intake / Output totals update and persist', async () => {
    await mount([pt()]);
    await listed('Admitted One');
    fireEvent.change(screen.getByPlaceholderText('ml'), { target: { value: '500' } });
    fireEvent.click(screen.getByText('+ Add'));
    await waitFor(() => expect(h.updatePatient).toHaveBeenCalled());
    expect(h.updatePatient.mock.calls[0][1].daily_orders[1].ioLog[0]).toMatchObject({ type: 'intake', kind: 'IV Fluid', ml: 500 });
  });

  it('MAR: 1-0-1 becomes Morning + Night slots; Mark Given stores time, nurse and ward', async () => {
    await mount([pt()]);
    await listed('Admitted One');
    fireEvent.click(screen.getByText('Day 1'));
    tab('Medications');
    const buttons = await screen.findAllByText('Mark Given');
    expect(buttons.length).toBe(2); // morning + night, no afternoon
    fireEvent.click(buttons[0]);
    await waitFor(() => expect(h.updatePatient).toHaveBeenCalledTimes(1));
    const med = h.updatePatient.mock.calls[0][1].daily_orders[0].meds[0];
    expect(med.administrations).toHaveLength(1);
    expect(med.administrations[0]).toMatchObject({ slot: 'morning', by: 'Sister A', ward: 'Male Ward' });
    expect(med.administrations[0].at).toBeTruthy();
    expect(med.given).toBe(false); // night dose still pending
    await waitFor(() => expect(pats[0].dailyOrders[0].meds[0].administrations).toHaveLength(1));
  });

  it('a failed MAR save rolls the tick back', async () => {
    h.updatePatient.mockResolvedValue({ error: { message: 'offline' } });
    await mount([pt()]);
    await listed('Admitted One');
    fireEvent.click(screen.getByText('Day 1'));
    tab('Medications');
    fireEvent.click((await screen.findAllByText('Mark Given'))[0]);
    await waitFor(() => expect(h.updatePatient).toHaveBeenCalled());
    expect(await screen.findByText(/Could not save to server/)).toBeTruthy();
    await waitFor(() => expect(screen.getAllByText('Mark Given').length).toBe(2));
  });

  it('Lab queue: ordered test -> Mark Sample Collected & Sent to Lab stores lab_sample for the Laboratory Desk', async () => {
    await mount([pt({ investigationsOrdered: ['CBC', 'Blood Culture'], labStatus: 'Pending' })]);
    await listed('Admitted One');
    tab('Pharmacy');
    expect(await screen.findByText(/EDTA tube/)).toBeTruthy();
    expect(screen.getByText(/Blood culture bottles/)).toBeTruthy();
    fireEvent.click(screen.getAllByText(/Mark Sample Collected/)[0]);
    await waitFor(() => expect(h.updatePatient).toHaveBeenCalled());
    const sample = h.updatePatient.mock.calls[0][1].lab_sample;
    expect(sample).toMatchObject({ collected: true, by: 'Sister A', ward: 'Male Ward' });
    expect(Object.keys(sample.tests)).toHaveLength(1);
    expect(await screen.findByText('Sample sent to Lab')).toBeTruthy();
  });

  it('shows Accepted / Report Ready from the lab and the report text', async () => {
    await mount([pt({ investigationsOrdered: ['CBC', 'RFT'], completedTests: ['CBC'], labTriage: { RFT: { status: 'accepted' } }, labSample: { tests: { RFT: { at: 'x' } } },
      labResults: 'DIAGNOSTIC LAB (Path/Micro/Biochem): CBC [Hemoglobin (Hb): 13.5 (Ref: 13-17)]' })]);
    await listed('Admitted One');
    tab('Pharmacy');
    expect(await screen.findByText('Accepted by Lab')).toBeTruthy();
    expect(screen.getByText('Report Ready')).toBeTruthy();
    fireEvent.click(screen.getByText('View report'));
    expect(screen.getByText(/Hemoglobin \(Hb\): 13.5/)).toBeTruthy();
  });

  it('Drug request with the Urgent (STAT) switch goes to Pharmacy as Urgent; duplicates are blocked', async () => {
    await mount([pt()]);
    await listed('Admitted One');
    tab('Pharmacy');
    fireEvent.change(await screen.findByPlaceholderText(/Inj. Ceftriaxone/), { target: { value: 'Inj Adrenaline' } });
    fireEvent.click(screen.getByRole('switch', { name: 'Urgent (STAT)' }));
    fireEvent.click(screen.getByText('+ Send to Pharmacy'));
    await waitFor(() => expect(h.updatePatient).toHaveBeenCalled());
    expect(h.updatePatient.mock.calls[0][1].ipd_drug_requests[0]).toMatchObject({ name: 'Inj Adrenaline', priority: 'Urgent', status: 'Pending', requestedBy: 'Sister A' });
    fireEvent.change(screen.getByPlaceholderText(/Inj. Ceftriaxone/), { target: { value: 'inj adrenaline' } });
    fireEvent.click(screen.getByText('+ Send to Pharmacy'));
    expect(await screen.findByText(/already requested/)).toBeTruthy();
    expect(h.updatePatient).toHaveBeenCalledTimes(1);
  });

  it('Blood request needs a component and persists with its priority', async () => {
    await mount([pt()]);
    await listed('Admitted One');
    tab('Pharmacy');
    fireEvent.click(await screen.findByText('Send'));
    expect(await screen.findByText(/select a blood component/)).toBeTruthy();
    fireEvent.change(screen.getByDisplayValue('Component...'), { target: { value: 'PRBC (Packed Red Cells)' } });
    fireEvent.change(screen.getByPlaceholderText('Units'), { target: { value: '2' } });
    fireEvent.change(screen.getByDisplayValue('Routine'), { target: { value: 'Urgent' } });
    fireEvent.click(screen.getByText('Send'));
    await waitFor(() => expect(h.updatePatient).toHaveBeenCalled());
    expect(h.updatePatient.mock.calls[0][1].blood_requests[0]).toMatchObject({ component: 'PRBC (Packed Red Cells)', units: '2', urgency: 'Urgent', status: 'Pending' });
  });

  it('Shift note and discharge checklist persist to ward_notes', async () => {
    await mount([pt()]);
    await listed('Admitted One');
    tab('Shift Notes');
    fireEvent.change(await screen.findByPlaceholderText(/Nursing observations/), { target: { value: 'Slept well, no fever' } });
    fireEvent.click(screen.getByText(/Add .* Note/));
    await waitFor(() => expect(h.updatePatient).toHaveBeenCalledTimes(1));
    expect(h.updatePatient.mock.calls[0][1].ward_notes.shiftNotes[0]).toMatchObject({ text: 'Slept well, no fever', by: 'Sister A' });
    fireEvent.click(screen.getByLabelText(/Bill cleared/));
    await waitFor(() => expect(h.updatePatient).toHaveBeenCalledTimes(2));
    expect(h.updatePatient.mock.calls[1][1].ward_notes.discharge.items.bill).toBe(true);
  });

  it('alert strip counts samples to collect and shows new pharmacy updates after the first load', async () => {
    await mount([pt({ investigationsOrdered: ['CBC'], labStatus: 'Pending', ipdDrugRequests: [{ id: 'r0', name: 'Old drug', status: 'Sent' }] })]);
    await listed('Admitted One');
    expect(screen.getByText(/Samples to collect: 1/)).toBeTruthy();
    expect(screen.queryByText(/1 new/)).toBeNull(); // already-sent items are baseline, not news
  });
});

describe('ipd nursing domain', () => {
  it('formats and sorts beds numerically', () => {
    expect(bedLabel('7')).toBe('Bed-07');
    expect(bedLabel('Bed-03')).toBe('Bed-03');
    expect(sortByBed([{ bedNo: '10' }, { bedNo: '2' }, { bedNo: 'Bed-01' }]).map((p) => p.bedNo)).toEqual(['Bed-01', '2', '10']);
  });
  it('turns dosages into MAR slots', () => {
    expect(doseSlots('1-0-1')).toEqual(['morning', 'night']);
    expect(doseSlots('0-1-0')).toEqual(['afternoon']);
    expect(doseSlots('TDS')).toEqual(['morning', 'afternoon', 'night']);
    expect(doseSlots('stat')).toEqual(['stat']);
    expect(medSlots({ dosage: '1-0-1', given: true }).every((s) => s.given && s.legacy)).toBe(true);
  });
  it('slot due state follows the clock', () => {
    const at = (h, m = 0) => new Date(2026, 11, 6, h, m);
    expect(slotState('morning', false, at(9))).toBe('overdue');
    expect(slotState('afternoon', false, at(13, 30))).toBe('due');
    expect(slotState('night', false, at(9))).toBe('later');
    expect(slotState('morning', true, at(23))).toBe('given');
  });
  it('flags abnormal vitals', () => {
    expect(flagVital('spo2', '92')).toBe('amber');
    expect(flagVital('spo2', '88')).toBe('red');
    expect(flagVital('spo2', '98')).toBe('');
    expect(flagVital('temp', '101')).toBe('amber');
    expect(flagVital('temp', '103')).toBe('red');
    expect(flagVital('bp', '150/95')).toBe('amber');
    expect(flagVital('bp', '85/50')).toBe('red');
    expect(flagVital('bp', '120/80')).toBe('');
  });
  it('totals intake / output', () => {
    const t = ioTotals({ ioLog: [{ type: 'intake', kind: 'IV Fluid', ml: 500 }, { type: 'intake', kind: 'Oral', ml: 200 }, { type: 'output', kind: 'Urine', ml: 300 }] });
    expect(t).toMatchObject({ intake: 700, ivFluid: 500, urine: 300, output: 300, balance: 400 });
  });
  it('lab stage follows the lab desk state', () => {
    expect(labStage({}, 'CBC').stage).toBe('ordered');
    expect(labStage({ labSample: { tests: { CBC: { at: 'x' } } } }, 'CBC').stage).toBe('collected');
    expect(labStage({ labTriage: { CBC: { status: 'accepted' } } }, 'CBC').stage).toBe('accepted');
    expect(labStage({ completedTests: ['CBC'] }, 'CBC').stage).toBe('ready');
    expect(labStage({ completedTests: ['CBC'], labTriage: { CBC: { status: 'rejected', reason: 'Hemolyzed' } } }, 'CBC').stage).toBe('rejected');
  });
  it('discharge checklist auto-ticks derived items', () => {
    const c = dischargeChecklist({ dailyOrders: [], ipdDrugRequests: [], investigationsOrdered: [], wardNotes: { discharge: { items: { bill: true } } } });
    expect(c.items.find((i) => i.key === 'bill').done).toBe(true);
    expect(c.items.find((i) => i.key === 'labs').done).toBe(true);
    expect(c.items.find((i) => i.key === 'summary').done).toBe(false);
  });
});
