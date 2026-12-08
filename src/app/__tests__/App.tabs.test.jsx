// @vitest-environment jsdom
// Smoke: logged in as admin (all tabs), every tab renders without a runtime error,
// with data flowing through the real providers (repos mocked).
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, waitFor } from '@testing-library/react';

const { row } = vi.hoisted(() => ({ row: (id, over = {}) => ({ id, uhid: 'U' + id, name: 'Patient ' + id, age: 30, gender: 'male', status: 'Doctor', hospital_id: 'H1', ...over }) }));
vi.mock('../../services/supabase/settingsRepo', () => ({
  fetchSettingsRow: vi.fn().mockResolvedValue({ data: { name: 'CHC Test', wards: [{ name: 'Male Ward', beds: 10 }], role_passwords: {} } }),
  upsertSettingsRow: vi.fn().mockResolvedValue({ error: null }),
}));
vi.mock('../../services/supabase/patientRepo', () => ({
  listActivePatients: vi.fn().mockResolvedValue({ data: [row(1), row(2, { status: 'Lab', lab_status: 'Pending' })], error: null }),
  subscribeToPatients: vi.fn(() => () => {}),
  updatePatient: vi.fn().mockResolvedValue({ error: null }),
  insertPatient: vi.fn(), deletePatientRow: vi.fn(), listLabBillRows: vi.fn().mockResolvedValue({ data: [], error: null }),
  searchPatientByUhidOrName: vi.fn().mockResolvedValue({ data: [], error: null }),
  findLastUhidWithPrefix: vi.fn().mockResolvedValue({ data: [], error: null }),
}));
vi.mock('../../services/supabase/inventoryRepo', () => ({
  listInventory: vi.fn().mockResolvedValue({ data: [{ id: 1, name: 'Paracetamol 500mg', stock: 10, hospital_id: 'H1' }] }),
  subscribeToInventory: vi.fn(() => () => {}),
  insertInventoryItem: vi.fn(), insertInventoryRows: vi.fn(), updateInventoryItem: vi.fn(), deleteInventoryItem: vi.fn(),
}));
vi.mock('../../services/supabase/authService', () => ({
  signInWithPassword: vi.fn(), signOut: vi.fn(), fetchProfile: vi.fn(), fetchProfileWithHospital: vi.fn(), findHospital: vi.fn(),
}));
vi.mock('../../services/supabase/storageService', () => ({ uploadImageToStorage: vi.fn() }));
vi.mock('../../lib/supabaseClient', () => ({ supabase: {} }));
vi.mock('../../lib/bridgeApi', () => ({ bridgeFetch: vi.fn() }));
vi.mock('html2pdf.js', () => ({ default: () => ({}) }));
vi.mock('../../components/AbhaRegistrationWidget', () => ({ default: () => null }));
vi.mock('../../components/TechoAlertBanner', () => ({ default: () => null }));
vi.mock('../../components/SyncStatusIndicator', () => ({ default: () => null }));
vi.mock('../../components/GmsclStockBadge', () => ({ default: () => null, GmsclAlertPanel: () => null }));

import App from '../../App';
import { SESSION_KEY } from '../../shared/utils/session';

const TABS = ['reception', 'nursing', 'doctor', 'review', 'ipd', 'ipd_nurse', 'lab', 'pharmacy', 'settings'];
afterEach(() => { cleanup(); localStorage.clear(); });

describe('App renders every tab through the providers', () => {
  for (const tab of TABS) {
    it(`admin -> ${tab}`, async () => {
      localStorage.setItem(SESSION_KEY, JSON.stringify({
        currentRole: { role: 'admin', fullName: 'Admin', hospitalId: 'H1', hospitalName: 'CHC Test', tabs: TABS },
        activeTab: tab,
      }));
      const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
      const { container } = render(<App />);
      await waitFor(() => expect(container.textContent).toContain('Reception'));   // sidebar is up
      await new Promise(r => setTimeout(r, 50));                                    // let provider effects settle
      expect(container.textContent.length).toBeGreaterThan(100);
      const reactErrors = errors.mock.calls.filter(c => /The above error occurred|Uncaught|is not defined|Cannot read/.test(String(c[0])));
      expect(reactErrors).toEqual([]);
      errors.mockRestore();
    });
  }
});
