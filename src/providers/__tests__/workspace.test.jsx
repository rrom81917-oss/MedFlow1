// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, cleanup, act, waitFor } from '@testing-library/react';

const h = vi.hoisted(() => ({ fetchSettingsRow: vi.fn() }));
vi.mock('../../services/supabase/settingsRepo', () => ({ fetchSettingsRow: h.fetchSettingsRow, upsertSettingsRow: vi.fn() }));
vi.mock('../../services/supabase/patientRepo', () => ({ listActivePatients: vi.fn().mockResolvedValue({ data: [], error: null }), subscribeToPatients: vi.fn(() => () => {}), updatePatient: vi.fn() }));
vi.mock('../../services/supabase/inventoryRepo', () => ({ listInventory: vi.fn().mockResolvedValue({ data: [] }), subscribeToInventory: vi.fn(() => () => {}) }));
vi.mock('../../services/supabase/mappers/patientMapper', () => ({ mapDbPatientToUi: (r) => r }));

import { Providers } from '../../app/Providers';
import { useAuth, useHospitalSettings, useWorkspace } from '..';

let api;
const Probe = () => { api = { ws: useWorkspace(), auth: useAuth(), hs: useHospitalSettings() }; return null; };
beforeEach(async () => {
  h.fetchSettingsRow.mockResolvedValue({ data: { name: 'CHC', role_passwords: {}, departments: [{ name: 'Medicine', active: true, doctors: [{ name: 'Dr Pin', pin: '1234' }, { name: 'Dr Open' }] }] } });
  render(<Providers><Probe /></Providers>);
  act(() => api.auth.setCurrentRole({ role: 'doctor', hospitalId: 'H1', tabs: [] }));
  await waitFor(() => expect(api.hs.settingsLoaded).toBe(true));
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('WorkspaceProvider', () => {
  it('starts with neutral filters', () => {
    expect(api.ws).toMatchObject({ reviewDoctorFilter: 'All', nursingBifurcation: 'All', ipdNurseWardFilter: 'All', labCategoryFilter: 'All', receptionSubTab: 'opd', doctorFilterUnlocked: {}, ipdActiveDayMap: {} });
  });
  it('setters update shared state for every consumer', () => {
    act(() => api.ws.setNursingBifurcation('Cardiology'));
    act(() => api.ws.setIpdActiveDayMap({ p1: 'd2' }));
    expect(api.ws.nursingBifurcation).toBe('Cardiology');
    expect(api.ws.ipdActiveDayMap).toEqual({ p1: 'd2' });
  });
  describe('selectDoctorFilterWithPin', () => {
    it("'All' always applies", () => {
      const set = vi.fn(); api.ws.selectDoctorFilterWithPin('review', 'Medicine', 'All', set);
      expect(set).toHaveBeenCalledWith('All');
    });
    it('a doctor without a PIN applies immediately and is remembered as unlocked', () => {
      const set = vi.fn(); act(() => api.ws.selectDoctorFilterWithPin('review', 'Medicine', 'Dr Open', set));
      expect(set).toHaveBeenCalledWith('Dr Open');
      expect(api.ws.doctorFilterUnlocked).toEqual({ review: 'Dr Open' });
    });
    it('wrong PIN is rejected with a toast; right PIN applies and unlocks; cancel does nothing', () => {
      const set = vi.fn();
      const prompt = vi.spyOn(window, 'prompt');
      prompt.mockReturnValueOnce(null);
      act(() => api.ws.selectDoctorFilterWithPin('review', 'Medicine', 'Dr Pin', set));
      expect(set).not.toHaveBeenCalled();
      prompt.mockReturnValueOnce('0000');
      act(() => api.ws.selectDoctorFilterWithPin('review', 'Medicine', 'Dr Pin', set));
      expect(set).not.toHaveBeenCalled();
      prompt.mockReturnValueOnce('1234');
      act(() => api.ws.selectDoctorFilterWithPin('review', 'Medicine', 'Dr Pin', set));
      expect(set).toHaveBeenCalledWith('Dr Pin');
      expect(api.ws.doctorFilterUnlocked.review).toBe('Dr Pin');
      prompt.mockClear();
      act(() => api.ws.selectDoctorFilterWithPin('review', 'Medicine', 'Dr Pin', set));   // already unlocked -> no prompt
      expect(prompt).not.toHaveBeenCalled();
    });
  });
});
