// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, act } from '@testing-library/react';

// Pages are covered by their own tests: stub them so this test is only about the shell (sidebar, role gating, tab panes).
const { stub } = vi.hoisted(() => ({ stub: (name) => () => <div data-testid={`page-${name}`}>{name} page</div> }));
vi.mock('../../features/reception', () => ({ ReceptionPage: stub('reception'), ReceptionSidebarBadge: () => null, receptionHeaderTitle: () => 'Desk Reception – OPD' }));
vi.mock('../../features/nursing', () => ({ NursingPage: stub('nursing'), IpdNursingPage: stub('ipd_nurse') }));
vi.mock('../../features/doctor', () => ({ DoctorPage: stub('doctor'), DischargeWizard: () => <div data-testid="discharge-wizard" />, ConsultationProvider: ({ children }) => <>{children}</>, useConsultation: () => ({}), DoctorDeptSelect: () => <div data-testid="doctor-dept-select" /> }));
vi.mock('../../features/ipd', () => ({ IpdPage: stub('ipd'), useIpdOrders: () => ({}) }));
vi.mock('../../features/lab', () => ({ LabPage: stub('lab'), LabSidebarBadge: () => null, LabRefreshButton: () => null }));
vi.mock('../../features/billing', () => ({ ReviewPage: stub('review'), useBillingActions: () => ({}) }));
vi.mock('../../features/pharmacy', () => ({ PharmacyPage: stub('pharmacy'), PharmacySidebarBadge: () => null, PharmacyRefreshButton: () => null, PharmacyAlertBell: () => null }));
vi.mock('../../features/settings', () => ({ SettingsPage: stub('settings') }));
vi.mock('../../components/SyncStatusIndicator', () => ({ default: () => null }));
vi.mock('../../services/supabase/settingsRepo', () => ({ fetchSettingsRow: vi.fn().mockResolvedValue({ data: null }), upsertSettingsRow: vi.fn() }));
vi.mock('../../services/supabase/patientRepo', () => ({ listActivePatients: vi.fn().mockResolvedValue({ data: [], error: null }), subscribeToPatients: vi.fn(() => () => {}), updatePatient: vi.fn() }));
vi.mock('../../services/supabase/inventoryRepo', () => ({ listInventory: vi.fn().mockResolvedValue({ data: [] }), subscribeToInventory: vi.fn(() => () => {}) }));
vi.mock('../../services/supabase/mappers/patientMapper', () => ({ mapDbPatientToUi: (r) => r }));

import { ToastProvider, AuthProvider, HospitalSettingsProvider, WorkspaceProvider, useAuth, useWorkspace } from '../../providers';
import { AppShell } from '../layout/AppShell';

let auth, ws;
const Probe = () => { auth = useAuth(); ws = useWorkspace(); return null; };
const mount = (tabs, activeTab = tabs[0]) => {
  const handleLogout = vi.fn(), switchRole = vi.fn();
  render(<ToastProvider><AuthProvider><HospitalSettingsProvider><WorkspaceProvider><Probe /><AppShell handleLogout={handleLogout} switchRole={switchRole} /></WorkspaceProvider></HospitalSettingsProvider></AuthProvider></ToastProvider>);
  act(() => { auth.setCurrentRole({ role: 'x', hospitalId: 'H1', tabs }); ws.setActiveTab(activeTab); });
  return { handleLogout, switchRole };
};
afterEach(() => { cleanup(); localStorage.clear(); });

describe('AppShell', () => {
  it('shows only the sidebar entries the role is allowed (tabs)', () => {
    mount(['reception', 'lab']);
    expect(screen.getByText('Reception')).toBeTruthy();
    expect(screen.getByText('Laboratory')).toBeTruthy();
    for (const hidden of ['Nursing Station', 'MO Consultation', 'Pharmacy', 'Settings', 'IPD Doctor']) expect(screen.queryByText(hidden)).toBeNull();
  });
  it('renders the active tab\'s page; clicking another entry opens it', () => {
    mount(['reception', 'lab']);
    expect(screen.getByTestId('page-reception')).toBeTruthy();
    expect(screen.queryByTestId('page-lab')).toBeNull();            // never opened -> not mounted
    fireEvent.click(screen.getByText('Laboratory'));
    expect(screen.getByTestId('page-lab')).toBeTruthy();
    expect(ws.activeTab).toBe('lab');
  });
  it('keeps a visited tab mounted (hidden) when you switch away', () => {
    mount(['reception', 'lab']);
    fireEvent.click(screen.getByText('Laboratory'));
    fireEvent.click(screen.getByText('Reception'));
    expect(screen.getByTestId('page-lab').parentElement.style.display).toBe('none');
    expect(screen.getByTestId('page-reception').parentElement.style.display).toBe('contents');
  });
  it('sidebar collapses and expands', () => {
    mount(['reception']);
    fireEvent.click(screen.getByTitle('Collapse menu'));
    expect(screen.getByTitle('Expand menu')).toBeTruthy();
    expect(screen.queryByText('Logout')).toBeNull();                // labels hidden, icon-only
    fireEvent.click(screen.getByTitle('Expand menu'));
    expect(screen.getByText('Logout')).toBeTruthy();
  });
  it('Logout and Switch Role call the handlers from the auth gate', () => {
    const { handleLogout, switchRole } = mount(['reception']);
    fireEvent.click(screen.getByTitle('Logout'));
    fireEvent.click(screen.getByTitle('Switch Role'));
    expect(handleLogout).toHaveBeenCalledTimes(1);
    expect(switchRole).toHaveBeenCalledTimes(1);
  });
  it("a doctor login sees OPD / IPD / Review links, the Doctor's Desk title and the department select", () => {
    const handleLogout = vi.fn(), switchRole = vi.fn();
    render(<ToastProvider><AuthProvider><HospitalSettingsProvider><WorkspaceProvider><Probe /><AppShell handleLogout={handleLogout} switchRole={switchRole} /></WorkspaceProvider></HospitalSettingsProvider></AuthProvider></ToastProvider>);
    act(() => { auth.setCurrentRole({ role: 'doctor', hospitalId: 'H1', userName: 'Dr. Ramesh', tabs: ['doctor', 'review', 'ipd'] }); ws.setActiveTab('doctor'); });
    for (const label of ['OPD', 'IPD', 'Review / MO Final Review']) expect(screen.getByText(label)).toBeTruthy();
    expect(screen.queryByText('MO Consultation')).toBeNull();
    expect(screen.getByText("Doctor's Desk")).toBeTruthy();
    expect(screen.getByTestId('doctor-dept-select')).toBeTruthy();
    expect(screen.getByText('Dr. Ramesh')).toBeTruthy();           // "Logged in as" at the bottom of the sidebar
    expect(screen.getByTitle('Logout')).toBeTruthy();
    expect(screen.getByTitle('Switch Role')).toBeTruthy();
  });
  it('the discharge wizard is mounted at shell level (usable from any tab)', () => {
    mount(['ipd'], 'ipd');
    expect(screen.getByTestId('discharge-wizard')).toBeTruthy();
  });
});
