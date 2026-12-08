// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, cleanup, act, waitFor } from '@testing-library/react';

vi.mock('../../../services/supabase/settingsRepo', () => ({ fetchSettingsRow: vi.fn().mockResolvedValue({ data: { name: 'Dhunsol <CHC>', doctor_name: 'Dr Default', role_passwords: {} } }), upsertSettingsRow: vi.fn() }));
vi.mock('../../../services/supabase/patientRepo', () => ({ listActivePatients: vi.fn().mockResolvedValue({ data: [], error: null }), subscribeToPatients: vi.fn(() => () => {}), updatePatient: vi.fn() }));
vi.mock('../../../services/supabase/inventoryRepo', () => ({ listInventory: vi.fn().mockResolvedValue({ data: [] }), subscribeToInventory: vi.fn(() => () => {}) }));
vi.mock('../../../services/supabase/mappers/patientMapper', () => ({ mapDbPatientToUi: (r) => r }));
vi.mock('html2pdf.js', () => ({ default: () => ({ from() { return this; }, set() { return this; }, save() { return Promise.resolve(); } }) }));

import { Providers } from '../../../app/Providers';
import { useAuth, useHospitalSettings } from '../../../providers';
import { useDocuments } from '../useDocuments';

let api;
const Probe = () => { api = { docs: useDocuments(), auth: useAuth(), settings: useHospitalSettings() }; return null; };
beforeEach(async () => {
  render(<Providers><Probe /></Providers>);
  act(() => api.auth.setCurrentRole({ role: 'doctor', hospitalId: 'H1', tabs: [] }));
  await waitFor(() => expect(api.settings.settingsLoaded).toBe(true));
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const patient = { id: 'p1', name: 'Ramesh <b>X</b>', uhid: 'U1', age: 40, gender: 'male', department: 'Medicine', assignedDoctor: 'Dr Default',
  diagnoses: ['Fever'], prescriptions: [{ id: 'm1', name: 'Paracetamol', dosage: '1-0-1', duration: '3 days' }], followUpAdvice: 'Rest' };

describe('useDocuments', () => {
  it('exposes the document functions', () => {
    for (const k of ['getWatermarkHtml', 'buildPrescriptionHtml', 'buildDischargeHtml', 'generateAndSharePDF', 'printPrescription', 'sharePrescriptionPDF', 'printDischargeSummary', 'shareDischargeSummaryAsPDF'])
      expect(typeof api.docs[k]).toBe('function');
  });
  it('prescription HTML contains the patient, drug and doctor, and escapes HTML in names', () => {
    const html = api.docs.buildPrescriptionHtml(patient);
    expect(html).toContain('Paracetamol');
    expect(html).toContain('Dr Default');
    expect(html).not.toContain('<b>X</b>');           // escaped
    expect(html).toContain('&lt;b&gt;X&lt;/b&gt;');
  });
  it('printPrescription writes the HTML into a new window and prints', () => {
    const doc = { write: vi.fn(), close: vi.fn() };
    const win = { document: doc, focus: vi.fn(), print: vi.fn(), onload: null };
    vi.spyOn(window, 'open').mockReturnValue(win);
    api.docs.printPrescription(patient);
    expect(window.open).toHaveBeenCalled();
    expect(doc.write).toHaveBeenCalledWith(expect.stringContaining('Paracetamol'));
  });
});
