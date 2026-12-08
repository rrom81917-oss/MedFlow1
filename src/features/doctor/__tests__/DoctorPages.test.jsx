// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor, act } from '@testing-library/react';

const h = vi.hoisted(() => ({ listActivePatients: vi.fn(), updatePatient: vi.fn(), fetchSettingsRow: vi.fn(), groqChat: vi.fn() }));
vi.mock('../../../services/supabase/settingsRepo', () => ({ fetchSettingsRow: h.fetchSettingsRow, upsertSettingsRow: vi.fn() }));
vi.mock('../../../services/supabase/patientRepo', () => ({ listActivePatients: h.listActivePatients, subscribeToPatients: vi.fn(() => () => {}), updatePatient: h.updatePatient, deletePatientRow: vi.fn() }));
vi.mock('../../../services/supabase/inventoryRepo', () => ({ listInventory: vi.fn().mockResolvedValue({ data: [] }), subscribeToInventory: vi.fn(() => () => {}) }));
vi.mock('../../../services/supabase/mappers/patientMapper', () => ({ mapDbPatientToUi: (r) => r }));
vi.mock('../../../services/supabase/storageService', () => ({ uploadImageToStorage: vi.fn() }));
vi.mock('../../../services/ai', () => ({ groqChat: h.groqChat, transcribeToMedicalEnglish: vi.fn(), describeImage: vi.fn(), extractImageFindings: vi.fn().mockResolvedValue('') }));
vi.mock('html2pdf.js', () => ({ default: () => ({}) }));
vi.mock('../../../lib/bridgeApi', () => ({ bridgeFetch: vi.fn().mockResolvedValue({}) }));

import { Providers } from '../../../app/Providers';
import { useAuth, usePatients } from '../../../providers';
import { useConsultation, DoctorPage, DischargeWizard } from '..';
import { IpdPage } from '../../ipd';

let c, auth, pats;
const Probe = () => { c = useConsultation(); auth = useAuth(); pats = usePatients(); return null; };
const SETTINGS = { name: 'CHC', role_passwords: {}, wards: [{ name: 'Male Ward', capacity: 10 }], departments: [{ name: 'General Medicine', active: true, doctors: [{ name: 'Dr Duty', sign: '' }] }] };
const pt = (over = {}) => ({ id: 'p1', dbId: 'db1', uhid: 'U1', name: 'Ramesh', age: '40y', gender: 'male', status: 'Doctor', department: 'General Medicine', assignedDoctor: 'Dr Duty', ...over });
const ipd = (over = {}) => pt({
  id: 'i1', dbId: 'dbi1', name: 'Admitted One', status: 'IPD', ward: 'Male Ward', ipdDoctorName: 'Dr Duty',
  dailyOrders: [{ id: 'd1', label: 'Day 1', date: '05/01/2026', meds: [], advice: [], procedures: [], vitalsLog: [] }], ipdDrugRequests: [], ...over,
});
const mount = async (ui, patients, role = { role: 'doctor', doctorName: 'Dr Duty' }) => {
  h.listActivePatients.mockResolvedValue({ data: patients, error: null });
  h.fetchSettingsRow.mockResolvedValue({ data: SETTINGS });
  render(<Providers><Probe />{ui}</Providers>);
  act(() => auth.setCurrentRole({ hospitalId: 'H1', userName: 'Doc', tabs: ['doctor', 'ipd'], ...role }));
  await waitFor(() => expect(pats.length).toBe(patients.length));
};
beforeEach(() => { h.updatePatient.mockResolvedValue({ error: null }); h.groqChat.mockRejectedValue(new Error('offline')); vi.spyOn(console, 'error').mockImplementation(() => {}); });
afterEach(() => { cleanup(); vi.clearAllMocks(); vi.restoreAllMocks(); });

describe('DoctorPage', () => {
  it("queue shows this doctor's waiting patients only (other doctors' and other statuses hidden)", async () => {
    await mount(<DoctorPage />, [pt(), pt({ id: 'p2', dbId: 'db2', name: 'Other Docs Pt', assignedDoctor: 'Dr Else' }), pt({ id: 'p3', dbId: 'db3', name: 'In Lab', status: 'Lab' })]);
    await screen.findByText('Ramesh');
    expect(screen.queryByText('Other Docs Pt')).toBeNull();
    expect(screen.queryByText('In Lab')).toBeNull();
  });
  it('search narrows the queue; clicking a patient opens the consultation for them', async () => {
    await mount(<DoctorPage />, [pt(), pt({ id: 'p2', dbId: 'db2', name: 'Suresh', uhid: 'U2' })]);
    await screen.findByText('Ramesh');
    fireEvent.change(screen.getByPlaceholderText('Search queue by UHID or patient name...'), { target: { value: 'sures' } });
    await waitFor(() => expect(screen.queryByText('Ramesh')).toBeNull());
    fireEvent.click(screen.getByText('Suresh'));
    await waitFor(() => expect(c.selectedPatientId).toBe('p2'));
    expect(c.activePatient.name).toBe('Suresh');
    expect(await screen.findByPlaceholderText(/Fever x 3 days/)).toBeTruthy();      // history step of the consultation
  });
});

describe("Doctor's Desk: queue first, then the consultation window", () => {
  it('opens on the queue (no consultation form) with the four filter tabs', async () => {
    await mount(<DoctorPage />, [pt()]);
    await screen.findByText('Ramesh');
    expect(c.selectedPatientId).toBeNull();
    expect(screen.queryByPlaceholderText(/Fever x 3 days/)).toBeNull();
    for (const label of ['OPD', 'Emergency', 'Referral', 'TeCHO+ Alert']) expect(screen.getByRole('tab', { name: new RegExp(label.replace('+', '\\+')) })).toBeTruthy();
    expect(screen.getByText('[ Rx ]')).toBeTruthy();
  });
  it('Emergency patients are only under the Emergency tab', async () => {
    await mount(<DoctorPage />, [pt(), pt({ id: 'p2', dbId: 'db2', name: 'Casualty One', visitType: 'Emergency' })]);
    await screen.findByText('Ramesh');
    expect(screen.queryByText('Casualty One')).toBeNull();
    fireEvent.click(screen.getByRole('tab', { name: /Emergency/ }));
    expect(await screen.findByText('Casualty One')).toBeTruthy();
    expect(screen.queryByText('Ramesh')).toBeNull();
  });
  it('[ Rx ] opens the consultation: patient + vitals strip, horizontal stepper, Back to Queue returns', async () => {
    await mount(<DoctorPage />, [pt({ occupation: 'Farmer', contact: '9876543210', vitals: { temp: '99', pulse: '80', bp: '120/80', spo2: '98' } })]);
    fireEvent.click(await screen.findByText('[ Rx ]'));
    await waitFor(() => expect(c.selectedPatientId).toBe('p1'));
    const strip = await screen.findByTestId('patient-strip');
    for (const t of ['Ramesh', 'U1', 'Farmer', '9876543210', '120/80', '98']) expect(strip.textContent).toContain(t);
    for (const s of ['History & Symptoms', 'Examination & Investigation', 'Clinical Summary', 'Diagnosis', 'Rx (Treatment Plan)']) expect(screen.getByText(s)).toBeTruthy();
    fireEvent.click(screen.getByText(/Back to Queue/));
    await waitFor(() => expect(c.selectedPatientId).toBeNull());
    expect(await screen.findByText('[ Rx ]')).toBeTruthy();
  });
  it('the Referrals / Consults box shows only on the Diagnosis step', async () => {
    await mount(<DoctorPage />, [pt()]);
    fireEvent.click(await screen.findByText('[ Rx ]'));
    await waitFor(() => expect(c.selectedPatientId).toBe('p1'));
    for (const step of ['history', 'exams', 'findings', 'plan']) {
      act(() => c.setConsultStep(step));
      expect(screen.queryByTestId('referrals-box')).toBeNull();
    }
    act(() => c.setConsultStep('diagnosis'));
    expect(await screen.findByTestId('referrals-box')).toBeTruthy();
    expect(screen.getByText(/Refer to Dept/)).toBeTruthy();
  });
});

describe('DoctorPage split into step components (smoke)', () => {
  it('every consultation step, the referral panel and the admission-request modal render for a selected patient without errors', async () => {
    await mount(<DoctorPage />, [pt()]);
    fireEvent.click(await screen.findByText('[ Rx ]'));
    await waitFor(() => expect(c.selectedPatientId).toBe('p1'));
    const sizes = {};
    for (const step of ['history', 'exams', 'findings', 'diagnosis', 'plan']) {
      act(() => c.setConsultStep(step));
      sizes[step] = document.body.innerHTML.length;
      expect(sizes[step]).toBeGreaterThan(500);
    }
    // each step shows different content
    expect(new Set(Object.values(sizes)).size).toBeGreaterThan(2);
    act(() => c.setShowReferralForm(true));
    act(() => c.setShowAdmissionRequestModal(true));
    expect(document.body.innerHTML.length).toBeGreaterThan(sizes.plan);
    const reactErrors = console.error.mock.calls.filter((a) => /not defined|Cannot read|The above error/.test(String(a[0])));
    expect(reactErrors).toEqual([]);
  });
});

describe('IpdPage', () => {
  it('lists admitted patients, hides others, empty state otherwise', async () => {
    await mount(<IpdPage />, [ipd(), pt({ id: 'p9', dbId: 'db9', name: 'Not Admitted' })]);
    await screen.findByText(/Admitted One/);
    expect(screen.queryByText('Not Admitted')).toBeNull();
    cleanup();
    await mount(<IpdPage />, [pt()]);
    expect(await screen.findByText('No matching admitted patients.')).toBeTruthy();
  });
  it('adding a medication to the active day persists daily orders and queues an auto pharmacy request', async () => {
    await mount(<IpdPage />, [ipd()]);
    await screen.findByText(/Admitted One/);
    fireEvent.click(screen.getByText(/View Details/));
    fireEvent.change(screen.getByPlaceholderText('e.g., Inj. Ceftriaxone 1g IV'), { target: { value: 'Inj Ceftriaxone 1g' } });
    fireEvent.change(screen.getByPlaceholderText('Days (e.g. 7 Days)'), { target: { value: '5 Days' } });
    fireEvent.click(screen.getAllByText('Add')[0]);
    await waitFor(() => expect(h.updatePatient).toHaveBeenCalled());
    const [dbId, patch] = h.updatePatient.mock.calls[0];
    expect(dbId).toBe('dbi1');
    const med = patch.daily_orders[0].meds[0];
    expect(med).toMatchObject({ name: 'Inj Ceftriaxone 1g', dosage: '1-0-1', duration: '5 Days', totalDays: 5, dayNo: 1, given: false });
    expect(patch.ipd_drug_requests).toHaveLength(1);
    expect(patch.ipd_drug_requests[0]).toMatchObject({ status: 'Pending', auto: true, medId: med.id });
  });
  it('a blank medication name is ignored', async () => {
    await mount(<IpdPage />, [ipd()]);
    await screen.findByText(/Admitted One/);
    fireEvent.click(screen.getByText(/View Details/));
    fireEvent.click(screen.getAllByText('Add')[0]);
    await new Promise((r) => setTimeout(r, 30));
    expect(h.updatePatient).not.toHaveBeenCalled();
  });
});

describe('Discharge wizard (opened from the IPD page)', () => {
  const open = async () => {
    await mount(<><IpdPage /><DischargeWizard /></>, [ipd()]);
    await screen.findByText(/Admitted One/);
    fireEvent.click(screen.getByText(/View Details/));
    fireEvent.click(screen.getByText(/Discharge/, { selector: 'button' }));
  };
  it('opens on step 1; Next needs an outcome; Cancel closes without changes', async () => {
    await open();
    expect(await screen.findByText(/Step 1 of 3/)).toBeTruthy();
    expect(screen.getByText(/Next: Generate Summary/).closest('button').disabled).toBe(true);
    fireEvent.click(screen.getByText('Cancel'));
    await waitFor(() => expect(screen.queryByText(/Step 1 of 3/)).toBeNull());
    expect(h.updatePatient).not.toHaveBeenCalled();
  });
  it('LAMA needs the consent giver name + mobile before Next is enabled', async () => {
    await open();
    await screen.findByText(/Step 1 of 3/);
    fireEvent.click(screen.getByText('LAMA'));
    const next = screen.getByText(/Next: Generate Summary/).closest('button');
    expect(next.disabled).toBe(true);
    act(() => { c.setConsentGiverName('Son'); c.setConsentMobile('9876543210'); });
    await waitFor(() => expect(next.disabled).toBe(false));
  });
  it('Next moves to step 2 and calls the AI for the summary; AI failure is shown, not thrown', async () => {
    await open();
    await screen.findByText(/Step 1 of 3/);
    fireEvent.click(screen.getByText('Cured / Recovered'));
    fireEvent.click(screen.getByText(/Next: Generate Summary/));
    expect(await screen.findByText(/Step 2 of 3/)).toBeTruthy();
    await waitFor(() => expect(h.groqChat).toHaveBeenCalled());
    await waitFor(() => expect(c.dischargeSummaryError).toBeTruthy());
    expect(c.dischargeSummaryLoading).toBe(false);
  });
});
