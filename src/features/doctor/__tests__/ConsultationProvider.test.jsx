// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, cleanup, act, waitFor } from '@testing-library/react';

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
import { useAuth, usePatients, useWorkspace } from '../../../providers';
import { useConsultation } from '..';

let c, auth, pats, ws;
const Probe = () => { c = useConsultation(); auth = useAuth(); pats = usePatients(); ws = useWorkspace(); return null; };
const SETTINGS = { name: 'CHC', role_passwords: {}, departments: [{ name: 'General Medicine', active: true, doctors: [{ name: 'Dr Duty', sign: '' }] }] };
const pt = (over = {}) => ({ id: 'p1', dbId: 'db1', uhid: 'U1', name: 'Ramesh', age: '40y', gender: 'male', status: 'Doctor', department: 'General Medicine', assignedDoctor: 'Dr Duty', ...over });
const aiOk = (obj) => ({ ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify(obj) } }] }) });
const mount = async (patients = [pt()]) => {
  h.listActivePatients.mockResolvedValue({ data: patients, error: null });
  h.fetchSettingsRow.mockResolvedValue({ data: SETTINGS });
  render(<Providers><Probe /></Providers>);
  act(() => auth.setCurrentRole({ role: 'doctor', doctorName: 'Dr Duty', hospitalId: 'H1', userName: 'Doc', tabs: ['doctor'] }));
  await waitFor(() => expect(pats.length).toBe(patients.length));
  act(() => c.setSelectedPatientId(patients[0].id));
};
const SYM = { id: 's1', name: 'Fever' };

beforeEach(() => { h.updatePatient.mockResolvedValue({ error: null }); });
afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe('selection + history building', () => {
  it('selecting a patient exposes activePatient (live from the shared list)', async () => {
    await mount();
    expect(c.activePatient.name).toBe('Ramesh');
    act(() => c.setSelectedPatientId(null));
    expect(c.activePatient).toBeFalsy();
  });
  it('toggleSymptom adds then removes; setDuration stores number + unit', async () => {
    await mount();
    act(() => c.toggleSymptom(SYM));
    expect(c.selectedSymptoms.map((s) => s.id)).toEqual(['s1']);
    act(() => c.setDuration('s1', '3', 'Days'));
    expect(c.symptomDurations.s1).toEqual({ num: '3', unit: 'Days' });
    act(() => c.toggleSymptom(SYM));
    expect(c.selectedSymptoms).toEqual([]);
  });
});

describe('prescription drafting', () => {
  it('addManualMedicine uses the med inputs, appends, clears the inputs; removeMedicine deletes', async () => {
    await mount();
    act(() => { c.setMedName('Paracetamol 500mg'); c.setMedDosage('1-0-1'); c.setMedDuration('5 days'); });
    act(() => c.addManualMedicine());
    expect(c.prescriptions).toHaveLength(1);
    expect(c.prescriptions[0]).toMatchObject({ name: 'Paracetamol 500mg', dosage: '1-0-1', duration: '5 days' });
    expect(c.medName).toBe('');
    act(() => c.removeMedicine(c.prescriptions[0].id));
    expect(c.prescriptions).toEqual([]);
  });
  it('a blank medicine name is ignored', async () => {
    await mount();
    act(() => c.addManualMedicine());
    expect(c.prescriptions).toEqual([]);
  });
  it('advice / procedures go to non-pharmacological management and can be removed by index', async () => {
    await mount();
    act(() => c.setManualAdviceInput('Rest')); act(() => c.addManualAdvice());
    act(() => c.setManualProcedureInput('Dressing')); act(() => c.addManualProcedure());
    expect(c.nonPharmManagement).toEqual([{ type: 'Advice', text: 'Rest' }, { type: 'Procedure', text: 'Dressing' }]);
    act(() => c.removeNonPharmItem(0));
    expect(c.nonPharmManagement).toEqual([{ type: 'Procedure', text: 'Dressing' }]);
  });
});

describe('investigations -> lab', () => {
  it('manual investigation + toggle + remove', async () => {
    await mount();
    act(() => c.setManualInvestigation('CBC')); act(() => c.addManualInvestigation());
    expect(c.selectedInvestigations).toContain('CBC');
    act(() => c.toggleInvestigation('LFT'));
    expect(c.selectedInvestigations).toEqual(expect.arrayContaining(['CBC', 'LFT']));
    act(() => c.removeInvestigation('CBC'));
    expect(c.selectedInvestigations).toEqual(['LFT']);
  });
  it('sendToLab keeps the patient with the doctor, marks lab Pending, saves the draft, persists', async () => {
    await mount();
    act(() => { c.toggleSymptom(SYM); c.toggleInvestigation('CBC'); });
    act(() => c.sendToLab());
    await waitFor(() => expect(h.updatePatient).toHaveBeenCalled());
    const [dbId, patch] = h.updatePatient.mock.calls[0];
    expect(dbId).toBe('db1');
    expect(patch).toMatchObject({ status: 'Doctor', lab_status: 'Pending', investigations_ordered: ['CBC'], saved_investigations: ['CBC'] });
    expect(patch.saved_symptoms.map((s) => s.id)).toEqual(['s1']);
    expect(pats[0]).toMatchObject({ labStatus: 'Pending', investigationsOrdered: ['CBC'] });
  });
});

describe('AI engines (Groq mocked)', () => {
  it('runAIEngine does nothing without symptoms or history', async () => {
    await mount();
    await act(async () => { await c.runAIEngine(); });
    expect(h.groqChat).not.toHaveBeenCalled();
  });
  it('runAIEngine success: stores the result, pre-selects its ddx, moves to the diagnosis step', async () => {
    h.groqChat.mockResolvedValue(aiOk({ ddx: ['Viral fever', 'Dengue'], summary: 's' }));
    await mount();
    act(() => c.toggleSymptom(SYM));
    await act(async () => { await c.runAIEngine(); });
    expect(c.aiResult.ddx).toEqual(['Viral fever', 'Dengue']);
    expect(c.selectedDdx).toEqual(['Viral fever', 'Dengue']);
    expect(c.consultStep).toBe('diagnosis');
    expect(c.aiLoading).toBe(false);
    const body = h.groqChat.mock.calls[0][0];
    expect(JSON.stringify(body)).toContain('Fever');
  });
  it('runAIEngine HTTP error -> readable error, no result', async () => {
    h.groqChat.mockResolvedValue({ ok: false, status: 500, statusText: 'Boom', json: async () => { throw new Error('no json'); } });
    await mount();
    act(() => c.toggleSymptom(SYM));
    await act(async () => { await c.runAIEngine(); });
    expect(c.aiError).toBe('Server error: 500 Boom');
    expect(c.aiResult).toBeNull();
    expect(c.aiLoading).toBe(false);
  });
  it('runAIEngine network failure -> friendly error', async () => {
    h.groqChat.mockRejectedValue(new Error('offline'));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await mount();
    act(() => c.toggleSymptom(SYM));
    await act(async () => { await c.runAIEngine(); });
    expect(c.aiError).toBe('Failed to connect to AI Engine. Please try again.');
  });
  it('runExamSuggestionEngine success + error', async () => {
    h.groqChat.mockResolvedValueOnce(aiOk({ suggestions: ['Check chest'] }));
    await mount();
    act(() => c.toggleSymptom(SYM));
    await act(async () => { await c.runExamSuggestionEngine(); });
    expect(c.examSuggestions).toEqual({ suggestions: ['Check chest'] });
    h.groqChat.mockResolvedValueOnce({ ok: false, status: 429, statusText: 'Too Many' });
    await act(async () => { await c.runExamSuggestionEngine(); });
    expect(c.aiExamError).toBe('Server error: 429 Too Many');
  });
  it('generateAIPrescription fills medications + advice/procedures and sets the route of care', async () => {
    h.groqChat.mockResolvedValue(aiOk({ medications: [{ name: 'Inj Ceftriaxone', dosage: '1g BD', duration: '3 days' }], nonPharmacological: ['Rest'], proceduralManagement: ['IV cannulation'], routeOfCare: 'IPD' }));
    await mount();
    act(() => c.setAcceptedDiagnosis(['Pneumonia']));
    await act(async () => { await c.generateAIPrescription(); });
    expect(c.prescriptions.map((m) => m.name)).toEqual(['Inj Ceftriaxone']);
    expect(c.nonPharmManagement).toEqual([{ type: 'Advice', text: 'Rest' }, { type: 'Procedure', text: 'IV cannulation' }]);
    expect(c.aiRouteOfCare).toBe('IPD');
    expect(c.routeOverride).toBeNull();
  });
  it('acceptDiagnosis needs at least one diagnosis; manual text is appended', async () => {
    await mount();
    act(() => c.acceptDiagnosis());
    expect(c.acceptedDiagnosis).toEqual([]);
    act(() => { c.setSelectedDdx(['Dengue']); c.setManualDiagnosis('Anaemia'); });
    act(() => c.acceptDiagnosis());
    expect(c.acceptedDiagnosis).toEqual(['Dengue', 'Anaemia']);
  });
});

describe('finishing a consultation (route of care)', () => {
  const prep = async (meds, extra = {}) => {
    await mount([pt(extra)]);
    act(() => { c.setAcceptedDiagnosis(['Fever']); c.setPrescriptions(meds); });
  };
  it('plain oral meds -> OPD: patient goes to Pharmacy with diagnoses + prescriptions persisted', async () => {
    await prep([{ id: 1, name: 'Paracetamol 500mg', dosage: '1-0-1', duration: '3 days' }]);
    act(() => c.finishConsultation());
    await waitFor(() => expect(h.updatePatient).toHaveBeenCalled());
    const [dbId, patch] = h.updatePatient.mock.calls[0];
    expect(dbId).toBe('db1');
    expect(patch).toMatchObject({ status: 'Pharmacy', diagnoses: ['Fever'] });
    expect(patch.prescriptions[0].name).toBe('Paracetamol 500mg');
    expect(c.showAdmissionRequestModal).toBe(false);
  });
  it('an injection / IV drug means admission: opens the admission request with dept + doctor pre-filled, does NOT complete', async () => {
    await prep([{ id: 1, name: 'Inj Ceftriaxone', dosage: '1g', duration: '3 days' }]);
    act(() => c.finishConsultation());
    expect(c.showAdmissionRequestModal).toBe(true);
    expect(ws.admissionSelectedDept).toBe('General Medicine');
    expect(ws.admissionSelectedDoctor).toBe('Dr Duty');
    expect(h.updatePatient).not.toHaveBeenCalled();
  });
  it('the doctor can override the route back to OPD even with an IV drug', async () => {
    await prep([{ id: 1, name: 'Inj Ceftriaxone', dosage: '1g', duration: '3 days' }]);
    act(() => c.setRouteOverride('OPD'));
    act(() => c.finishConsultation());
    await waitFor(() => expect(h.updatePatient).toHaveBeenCalled());
    expect(h.updatePatient.mock.calls[0][1].status).toBe('Pharmacy');
  });
  it('pending lab tests keep lab status Pending when the patient moves on', async () => {
    await prep([{ id: 1, name: 'Paracetamol', dosage: '1-0-1', duration: '3 days' }], { investigationsOrdered: ['CBC'], completedTests: [], labStatus: 'Completed' });
    act(() => c.finishConsultation());
    await waitFor(() => expect(h.updatePatient).toHaveBeenCalled());
    expect(h.updatePatient.mock.calls[0][1].lab_status).toBe('Pending');
  });
  it('completeConsultation("IPD", ward) admits: status IPD, ward, admittedAt, and builds Day-1 orders from the prescription', async () => {
    await prep([{ id: 7, name: 'Inj Ceftriaxone', dosage: '1g', duration: '5 days' }]);
    act(() => { c.setNonPharmManagement([{ type: 'Advice', text: 'Bed rest' }, { type: 'Procedure', text: 'IV line' }]); c.setFollowUpAdvice('Review in 3 days'); });
    act(() => c.completeConsultation('IPD', 'Male Ward'));
    await waitFor(() => expect(h.updatePatient).toHaveBeenCalled());
    const patch = h.updatePatient.mock.calls[0][1];
    expect(patch).toMatchObject({ status: 'IPD', ward: 'Male Ward' });
    expect(patch.admitted_at).toBeTruthy();
    const day1 = patch.daily_orders[0];
    expect(day1.label).toBe('Day 1');
    expect(day1.meds[0]).toMatchObject({ name: 'Inj Ceftriaxone', dayNo: 1, totalDays: 5 });
    expect(day1.advice.map((a) => a.text)).toEqual(['Bed rest', 'Review in 3 days']);
    expect(day1.procedures.map((p) => p.text)).toEqual(['IV line']);
  });
  it('completeConsultation("Admission") sends the patient to the reception admission desk with the requested procedure/days', async () => {
    await prep([{ id: 7, name: 'Inj X', dosage: '1g', duration: '2 days' }]);
    act(() => { c.setAdmissionProcedureText('Appendectomy'); c.setAdmissionExpectedDays('3'); });
    act(() => c.completeConsultation('Admission', ''));
    await waitFor(() => expect(h.updatePatient).toHaveBeenCalled());
    expect(h.updatePatient.mock.calls[0][1]).toMatchObject({ status: 'Admission' });
    expect(pats[0]).toMatchObject({ status: 'Admission', admissionProcedure: 'Appendectomy', admissionExpectedDays: '3' });
  });
});

describe('discharge wizard state', () => {
  it('openDischargeModal resets the wizard and opens it on step 1', async () => {
    await mount([pt({ status: 'IPD' })]);
    act(() => { c.setConsentGiverName('old'); c.setDischargeOutcome('LAMA'); });
    act(() => c.openDischargeModal(pats[0]));
    expect(c.showDischargeModal).toBe(true);
    expect(c.dischargePatient.id).toBe('p1');
    expect(c.dischargeStep).toBe(1);
    expect(c.dischargeOutcome).toBe('');
    expect(c.consentGiverName).toBe('');
  });
  it('confirmDischargeAndSendToPharmacy: needs "days to give" for ticked meds; then persists outcome/consent/meds and closes', async () => {
    await mount([pt({ status: 'IPD' })]);
    act(() => c.openDischargeModal(pats[0]));
    act(() => { c.setDischargeOutcome('LAMA'); c.setConsentGiverName('Son'); c.setConsentRelation('Son'); c.setConsentMobile('99'); c.setConsentReason('Personal'); });
    act(() => c.setDischargeMedsDraft([{ key: 'k1', name: 'Para', dosage: '1-0-1', selected: true, daysLeft: '' }]));
    act(() => c.confirmDischargeAndSendToPharmacy());
    expect(h.updatePatient).not.toHaveBeenCalled();                       // blocked: days missing
    act(() => c.setDischargeMedsDraft([{ key: 'k1', name: 'Para', dosage: '1-0-1', selected: true, daysLeft: '5' }]));
    act(() => c.confirmDischargeAndSendToPharmacy());
    await waitFor(() => expect(h.updatePatient).toHaveBeenCalled());
    const [dbId, patch] = h.updatePatient.mock.calls[0];
    expect(dbId).toBe('db1');
    expect(patch).toMatchObject({ status: 'Pharmacy', discharge_outcome: 'LAMA', discharge_consent: { name: 'Son', relation: 'Son', mobile: '99', reason: 'Personal' } });
    expect(patch.discharge_meds).toEqual([{ id: 'k1', name: 'Para', dosage: '1-0-1', duration: '5 Days' }]);
    expect(c.showDischargeModal).toBe(false);
    expect(c.dischargePatient).toBeNull();
  });
  it('consent is only recorded for LAMA / DAMA / Referred / Death outcomes', async () => {
    await mount([pt({ status: 'IPD' })]);
    act(() => c.openDischargeModal(pats[0]));
    act(() => { c.setDischargeOutcome('Recovered'); c.setConsentGiverName('Ignored'); });
    act(() => c.confirmDischargeAndSendToPharmacy());
    await waitFor(() => expect(h.updatePatient).toHaveBeenCalled());
    expect(h.updatePatient.mock.calls[0][1].discharge_consent).toEqual({});
  });
});
