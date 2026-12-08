// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor, act } from '@testing-library/react';

const h = vi.hoisted(() => ({
  fetchSettingsRow: vi.fn(), signOut: vi.fn(),
  resolveHospitalByCode: vi.fn(), fetchLoginSettings: vi.fn(),
  verifyUserLogin: vi.fn(), activateUserWithPin: vi.fn(), checkUserIdAvailable: vi.fn(), logoutSession: vi.fn(),
  issueTempCredentials: vi.fn(), listManagedUsers: vi.fn(), resetTempPin: vi.fn(), manageUserStatus: vi.fn(), createFacility: vi.fn(),
  listFacilitiesForAuthority: vi.fn(), fetchFacilityStats: vi.fn(),
}));
vi.mock('../../../services/supabase/settingsRepo', () => ({ fetchSettingsRow: h.fetchSettingsRow, upsertSettingsRow: vi.fn() }));
vi.mock('../../../services/supabase/authService', () => ({ signOut: h.signOut, signInWithPassword: vi.fn(), fetchProfile: vi.fn(), findHospital: vi.fn(), fetchProfileWithHospital: vi.fn() }));
vi.mock('../../../services/supabase/staffAuthRepo', () => ({ resolveHospitalByCode: h.resolveHospitalByCode, fetchLoginSettings: h.fetchLoginSettings }));
vi.mock('../../../services/supabase/appUsersRepo', () => ({
  verifyUserLogin: h.verifyUserLogin, activateUserWithPin: h.activateUserWithPin, checkUserIdAvailable: h.checkUserIdAvailable, logoutSession: h.logoutSession,
  issueTempCredentials: h.issueTempCredentials, listManagedUsers: h.listManagedUsers, resetTempPin: h.resetTempPin, manageUserStatus: h.manageUserStatus, createFacility: h.createFacility,
}));
vi.mock('../../../services/supabase/authorityRepo', () => ({
  listFacilitiesForAuthority: h.listFacilitiesForAuthority, fetchFacilityStats: h.fetchFacilityStats,
  listUsedHospitalCodes: vi.fn(), insertHospital: vi.fn(), deleteHospital: vi.fn(), insertFacilitySettings: vi.fn(),
}));
vi.mock('../../../services/supabase/patientRepo', () => ({ listActivePatients: vi.fn().mockResolvedValue({ data: [], error: null }), subscribeToPatients: vi.fn(() => () => {}), updatePatient: vi.fn() }));
vi.mock('../../../services/supabase/inventoryRepo', () => ({ listInventory: vi.fn().mockResolvedValue({ data: [] }), subscribeToInventory: vi.fn(() => () => {}) }));
vi.mock('../../../services/supabase/mappers/patientMapper', () => ({ mapDbPatientToUi: (r) => r }));
vi.mock('../../../lib/supabaseClient', () => ({ supabase: {}, setDbSession: vi.fn(), clearDbSession: vi.fn(), getDbJwt: vi.fn().mockResolvedValue(null) }));

import { Providers } from '../../../app/Providers';
import { useAuth, useWorkspace, usePatients } from '../../../providers';
import { AuthGate, AuthorityDashboard } from '..';
import { SESSION_KEY } from '../../../shared/utils/session';

let auth, ws;
const Probe = () => { auth = useAuth(); ws = useWorkspace(); usePatients(); return null; };
const shellSpy = vi.fn();
const App = () => (
  <Providers><Probe />
    <AuthGate>{({ handleLogout, switchRole }) => { shellSpy({ handleLogout, switchRole }); return <div>SHELL for {auth.currentRole.role}</div>; }}</AuthGate>
  </Providers>
);
const HOSP = { id: 'H1', name: 'Dhunsol CHC', code: 'CHC-DHU-01' };
const user = (over = {}) => ({ id: 'u1', user_id: 'rita', name: 'Rita', role: 'RECEPTION', role_key: 'reception_billing', ...over });
const type = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const toStep2 = async () => {
  h.resolveHospitalByCode.mockResolvedValue(HOSP);
  fireEvent.change(screen.getByPlaceholderText('Enter Hospital ID'), { target: { value: 'CHC-DHU-01' } });
  fireEvent.click(screen.getByText('Continue'));
  await screen.findByText('Facility Staff & Role Login');
};
const staffLogin = (uid = 'rita', pw = 'secret123') => {
  type('User ID', uid);
  type('Password', pw);
  fireEvent.click(screen.getByText('Login'));
};

beforeEach(() => {
  localStorage.clear();
  h.fetchSettingsRow.mockResolvedValue({ data: { name: 'Dhunsol CHC', wards: [], labs: [] } });
  h.signOut.mockResolvedValue({});
  h.fetchLoginSettings.mockResolvedValue({ data: { labs: [{ name: 'Pathology Lab', category: 'Pathology' }] } });
  h.checkUserIdAvailable.mockResolvedValue(true);
});
afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe('Step 1 - Hospital ID landing screen', () => {
  it('is the default view: only Hospital ID, Continue and the supervisory link', () => {
    render(<App />);
    expect(screen.getByText('MedFlow AI')).toBeTruthy();
    expect(screen.getByText('Hospital login')).toBeTruthy();
    expect(screen.getByPlaceholderText('Enter Hospital ID')).toBeTruthy();
    expect(screen.getByText('Continue')).toBeTruthy();
    expect(screen.getByText('Are you THO / CDHO / RDD?')).toBeTruthy();
    expect(screen.getByText('Powered by Dr Ramesh Chaudhary Hospital AI Software.')).toBeTruthy();
    expect(screen.queryByText('First-Time User? Set Your Password')).toBeNull();
    expect(screen.queryByLabelText('User ID')).toBeNull();
    expect(screen.queryByLabelText('Password')).toBeNull();
  });
  it('blank and unknown Hospital IDs give clear errors', async () => {
    render(<App />);
    fireEvent.click(screen.getByText('Continue'));
    expect(await screen.findByText('Please enter the Hospital ID.')).toBeTruthy();
    h.resolveHospitalByCode.mockResolvedValue(null);
    fireEvent.change(screen.getByPlaceholderText('Enter Hospital ID'), { target: { value: 'NOPE' } });
    fireEvent.click(screen.getByText('Continue'));
    expect(await screen.findByText('Hospital ID not found. Please check and try again.')).toBeTruthy();
    expect(screen.queryByText('Facility Staff & Role Login')).toBeNull();
  });
});

describe('Step 2 - inside the hospital', () => {
  it('a verified Hospital ID opens the staff login with the code locked, a change link and the first-time link', async () => {
    render(<App />);
    await toStep2();
    expect(h.resolveHospitalByCode).toHaveBeenCalledWith('CHC-DHU-01');
    const locked = screen.getByLabelText('Hospital ID (locked)');
    expect(locked.value).toBe('CHC-DHU-01');
    expect(locked.readOnly).toBe(true);
    expect(screen.getByText('← Change Hospital ID')).toBeTruthy();
    expect(screen.getByText('First-Time User? Set Your Password')).toBeTruthy();
    expect(screen.queryByText('Are you THO / CDHO / RDD?')).toBeNull();
    fireEvent.click(screen.getByText('← Change Hospital ID'));
    expect(await screen.findByPlaceholderText('Enter Hospital ID')).toBeTruthy();
  });
  it('reception billing user -> app shell with desk and tabs preset, token kept for Manage Staff', async () => {
    h.verifyUserLogin.mockResolvedValue({ ok: true, token: 'tok1', user: user() });
    render(<App />);
    await toStep2();
    staffLogin();
    expect(await screen.findByText('SHELL for reception_billing')).toBeTruthy();
    expect(h.verifyUserLogin).toHaveBeenCalledWith({ facilityId: 'H1', userId: 'rita', password: 'secret123' });
    expect(auth.currentRole).toMatchObject({ hospitalId: 'H1', hospitalCode: 'CHC-DHU-01', tabs: ['reception'], sub: 'billing', userName: 'Rita', token: 'tok1' });
    expect(ws.receptionSubTab).toBe('billing');
    expect(ws.activeTab).toBe('reception');
    expect(auth.isLoggedIn).toBe(true);
  });
  it('wrong password shows the server message and stays on the login', async () => {
    h.verifyUserLogin.mockResolvedValue({ ok: false, error: 'INVALID_CREDENTIALS', message: 'Wrong User ID or password.' });
    render(<App />);
    await toStep2();
    staffLogin('rita', 'bad');
    expect(await screen.findByText('Wrong User ID or password.')).toBeTruthy();
    expect(screen.queryByText(/SHELL/)).toBeNull();
  });
  it('facility admin -> settings; doctor -> doctor filters; lab -> its category; general ward -> that ward', async () => {
    render(<App />);
    h.verifyUserLogin.mockResolvedValue({ ok: true, token: 't', user: user({ role: 'FACILITY_ADMIN', role_key: 'admin', name: 'Admin' }) });
    await toStep2();
    staffLogin('admin-chc');
    expect(await screen.findByText('SHELL for admin')).toBeTruthy();
    expect(ws.activeTab).toBe('settings');
    act(() => shellSpy.mock.calls.at(-1)[0].switchRole());
    await screen.findByText('Facility Staff & Role Login');

    h.verifyUserLogin.mockResolvedValue({ ok: true, token: 't', user: user({ role: 'DOCTOR', role_key: 'doctor', name: 'Dr Duty' }) });
    staffLogin('dr');
    expect(await screen.findByText('SHELL for doctor')).toBeTruthy();
    expect(ws.doctorTabDoctorFilter).toBe('Dr Duty');
    expect(ws.ipdDoctorFilter).toBe('Dr Duty');
    act(() => shellSpy.mock.calls.at(-1)[0].switchRole());
    await screen.findByText('Facility Staff & Role Login');

    h.verifyUserLogin.mockResolvedValue({ ok: true, token: 't', user: user({ role: 'LAB', role_key: 'lab:Pathology Lab', name: 'Lab Tech' }) });
    staffLogin('lab');
    expect(await screen.findByText('SHELL for lab')).toBeTruthy();
    expect(ws.labCategoryFilter).toBe('Pathology');
    act(() => shellSpy.mock.calls.at(-1)[0].switchRole());
    await screen.findByText('Facility Staff & Role Login');

    h.verifyUserLogin.mockResolvedValue({ ok: true, token: 't', user: user({ role: 'NURSING', role_key: 'ipd_ward:Male Ward', name: 'Ward Nurse' }) });
    staffLogin('ward');
    expect(await screen.findByText('SHELL for ipd_ward')).toBeTruthy();
    expect(ws.ipdNurseWardFilter).toBe('Male Ward');
  });
});

describe('First-Time User? Set Your Password', () => {
  const openForm = async () => {
    render(<App />);
    await toStep2();
    fireEvent.click(screen.getByText('First-Time User? Set Your Password'));
    await screen.findByText('Set Password');
  };
  it('shows the locked hospital, the activation fields and pre-fills the permanent User ID from the temporary one', async () => {
    await openForm();
    expect(screen.getByLabelText('Hospital ID (locked)').value).toBe('CHC-DHU-01');
    ['Temporary User ID', 'Temporary PIN', 'Permanent Unique User ID', 'New Password', 'Confirm Password'].forEach((l) => expect(screen.getByLabelText(l)).toBeTruthy());
    type('Temporary User ID', 'staff-01');
    expect(screen.getByLabelText('Permanent Unique User ID').value).toBe('staff-01');
    type('Permanent Unique User ID', 'my-own-id');
    type('Temporary User ID', 'staff-02');
    expect(screen.getByLabelText('Permanent Unique User ID').value).toBe('my-own-id');
    fireEvent.click(screen.getByText('← Back to Staff Login'));
    expect(await screen.findByText('Facility Staff & Role Login')).toBeTruthy();
  });
  it('blocks a User ID that is already taken anywhere (live, debounced) with the exact message', async () => {
    h.checkUserIdAvailable.mockResolvedValue(false);
    await openForm();
    type('Temporary User ID', 'staff-01');
    type('Permanent Unique User ID', 'rdd-office');
    expect(await screen.findByText('This User ID is already taken. Please choose a unique User ID.')).toBeTruthy();
    expect(h.checkUserIdAvailable).toHaveBeenCalledWith('rdd-office');
    expect(screen.getByText('Set Password').disabled).toBe(true);
    expect(h.activateUserWithPin).not.toHaveBeenCalled();
  });
  it('activates with the PIN and a free permanent User ID, then returns to the staff login', async () => {
    h.activateUserWithPin.mockResolvedValue({ ok: true, user_id: 'my-own-id' });
    await openForm();
    type('Temporary User ID', 'staff-01');
    type('Temporary PIN', '123456');
    type('Permanent Unique User ID', 'my-own-id');
    await waitFor(() => expect(screen.getByText('Set Password').disabled).toBe(false));
    type('New Password', 'longpassword');
    type('Confirm Password', 'longpassword');
    fireEvent.click(screen.getByText('Set Password'));
    expect(await screen.findByText(/Password set!/)).toBeTruthy();
    expect(h.activateUserWithPin).toHaveBeenCalledWith({ facilityId: 'H1', tempUserId: 'staff-01', tempPin: '123456', newUserId: 'my-own-id', password: 'longpassword' });
    expect(screen.getByLabelText('User ID').value).toBe('my-own-id');
  });
  it('keeping the temporary ID needs no availability check; short or mismatching passwords are rejected', async () => {
    await openForm();
    type('Temporary User ID', 'staff-01');
    type('Temporary PIN', '123456');
    type('New Password', 'short');
    type('Confirm Password', 'short');
    await waitFor(() => expect(screen.getByText('Set Password').disabled).toBe(false));
    fireEvent.click(screen.getByText('Set Password'));
    expect(await screen.findByText('Password must be at least 8 characters.')).toBeTruthy();
    type('New Password', 'longpassword');
    type('Confirm Password', 'different1');
    fireEvent.click(screen.getByText('Set Password'));
    expect(await screen.findByText('Passwords do not match.')).toBeTruthy();
    expect(h.checkUserIdAvailable).not.toHaveBeenCalled();
    expect(h.activateUserWithPin).not.toHaveBeenCalled();
  });
});

describe('Supervisory login (THO / CDHO / RDD)', () => {
  beforeEach(() => {
    h.listFacilitiesForAuthority.mockResolvedValue({ data: [], error: null });
    h.fetchFacilityStats.mockResolvedValue({ data: [], error: null });
    h.listManagedUsers.mockResolvedValue({ ok: true, users: [] });
  });
  it('the link switches the card to supervisory mode and back', async () => {
    render(<App />);
    fireEvent.click(screen.getByText('Are you THO / CDHO / RDD?'));
    expect(screen.getByText('Supervisory Login (THO / CDHO / RDD)')).toBeTruthy();
    expect(screen.getByLabelText('User ID')).toBeTruthy();
    expect(screen.getByLabelText('Password')).toBeTruthy();
    expect(screen.queryByPlaceholderText('Enter Hospital ID')).toBeNull();
    fireEvent.click(screen.getByText('← Back to Hospital Login'));
    expect(await screen.findByPlaceholderText('Enter Hospital ID')).toBeTruthy();
  });
  it('a THO logs in without a hospital id and lands on the THO dashboard; wrong credentials show an error', async () => {
    h.verifyUserLogin.mockResolvedValueOnce({ ok: false, error: 'INVALID_CREDENTIALS', message: 'Wrong User ID or password.' });
    render(<App />);
    fireEvent.click(screen.getByText('Are you THO / CDHO / RDD?'));
    staffLogin('tho1', 'bad');
    expect(await screen.findByText('Wrong User ID or password.')).toBeTruthy();
    h.verifyUserLogin.mockResolvedValueOnce({ ok: true, token: 'ta', user: { id: 'a1', user_id: 'tho1', name: 'THO One', role: 'THO', taluka: 'Dhunsol', district: 'Rajkot', region: 'Saurashtra' } });
    fireEvent.click(screen.getByText('Login'));
    expect(await screen.findByText(/THO Dashboard/)).toBeTruthy();
    expect(h.verifyUserLogin).toHaveBeenLastCalledWith({ facilityId: null, userId: 'tho1', password: 'bad' });
  });
});

describe('Authority dashboards - provisioning powers per role', () => {
  beforeEach(() => {
    h.listFacilitiesForAuthority.mockResolvedValue({ data: [], error: null });
    h.fetchFacilityStats.mockResolvedValue({ data: [], error: null });
    h.listManagedUsers.mockResolvedValue({ ok: true, users: [] });
  });
  const mount = async (role) => {
    render(<AuthorityDashboard authority={{ role, name: 'X', token: 't', taluka: 'T', district: 'D', region: 'R' }} onLogout={vi.fn()} />);
    await screen.findByText(new RegExp(`${role} Dashboard`));
  };
  it('CDHO is strictly read-only: no credential tab, no create buttons, no RPC for listing users', async () => {
    await mount('CDHO');
    expect(screen.getByText('Read-only oversight view')).toBeTruthy();
    expect(screen.queryByText(/Create/)).toBeNull();
    expect(screen.queryByText(/Reset/)).toBeNull();
    expect(h.listManagedUsers).not.toHaveBeenCalled();
  });
  it('RDD gets "Create CHC Admin Credentials"; THO gets "Create PHC Admin Credentials" and no facility creation', async () => {
    await mount('RDD');
    expect(screen.getByText('Create CHC Admin Credentials')).toBeTruthy();
    expect(screen.getByText('+ Create New Facility')).toBeTruthy();
    cleanup();
    await mount('THO');
    expect(screen.getByText('Create PHC Admin Credentials')).toBeTruthy();
    expect(screen.queryByText('Create CHC Admin Credentials')).toBeNull();
    expect(screen.queryByText('+ Create New Facility')).toBeNull();
  });
  it('RDD issues a CHC admin credential: live unique-ID check, then a slip with the PIN', async () => {
    h.listFacilitiesForAuthority.mockResolvedValue({ data: [{ hospital_id: 'H1', name: 'Dhunsol CHC', hospital_code: 'CHC-DHU-01', facility_type: 'CHC', taluka: 'T', district: 'D' }], error: null });
    h.issueTempCredentials.mockResolvedValue({ ok: true, user_id: 'admin-chc-dhu-01', temp_pin: '482913', facility_name: 'Dhunsol CHC', hospital_code: 'CHC-DHU-01' });
    await mount('RDD');
    fireEvent.click(screen.getByText('Create CHC Admin Credentials'));
    await waitFor(() => expect(screen.getByRole('option', { name: /Dhunsol CHC/ })).toBeTruthy());
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'H1' } });
    expect(screen.getByPlaceholderText('e.g., admin-chc-dhu-01').value).toBe('admin-chc-dhu-01');
    const btn = screen.getByText('Generate Temporary PIN');
    await waitFor(() => expect(btn.disabled).toBe(false));
    fireEvent.click(btn);
    expect(await screen.findByText(/Temporary PIN: 482913/)).toBeTruthy();
    expect(h.issueTempCredentials).toHaveBeenCalledWith(expect.objectContaining({ token: 't', role: 'FACILITY_ADMIN', facilityId: 'H1', tempUserId: 'admin-chc-dhu-01' }));
    expect(screen.getByText('Copy')).toBeTruthy();
    expect(screen.getByText('Share')).toBeTruthy();
  });
  it('a taken Temporary User ID blocks the button with the exact message', async () => {
    h.checkUserIdAvailable.mockResolvedValue(false);
    h.listFacilitiesForAuthority.mockResolvedValue({ data: [{ hospital_id: 'P1', name: 'Lakhani PHC', hospital_code: 'PHC-LAK-01', facility_type: 'PHC', taluka: 'T', district: 'D' }], error: null });
    await mount('THO');
    fireEvent.click(screen.getByText('Create PHC Admin Credentials'));
    await waitFor(() => expect(screen.getByRole('option', { name: /Lakhani PHC/ })).toBeTruthy());
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'P1' } });
    expect(await screen.findByText('This User ID is already taken. Please choose a unique User ID.')).toBeTruthy();
    expect(screen.getByText('Generate Temporary PIN').disabled).toBe(true);
    expect(h.issueTempCredentials).not.toHaveBeenCalled();
  });
});

describe('AuthGate - session + shell actions', () => {
  const session = (role = 'reception') => localStorage.setItem(SESSION_KEY, JSON.stringify({ currentRole: { role, hospitalId: 'H1', hospitalName: 'Dhunsol CHC', hospitalCode: 'CHC-DHU-01', tabs: ['reception'], userName: 'Rita', token: 'tok' }, activeTab: 'reception' }));
  it('a saved session skips the login and renders the shell directly', async () => {
    session();
    render(<App />);
    expect(await screen.findByText('SHELL for reception')).toBeTruthy();
    expect(screen.queryByPlaceholderText('Enter Hospital ID')).toBeNull();
  });
  it('the session is saved on login and updated when the tab changes', async () => {
    session();
    render(<App />);
    await screen.findByText('SHELL for reception');
    act(() => ws.setActiveTab('lab'));
    await waitFor(() => expect(JSON.parse(localStorage.getItem(SESSION_KEY)).activeTab).toBe('lab'));
  });
  it('logout clears the session, ends the DB session and returns to Step 1 (Hospital ID)', async () => {
    session();
    render(<App />);
    await screen.findByText('SHELL for reception');
    act(() => shellSpy.mock.calls.at(-1)[0].handleLogout());
    expect(await screen.findByPlaceholderText('Enter Hospital ID')).toBeTruthy();
    expect(localStorage.getItem(SESSION_KEY)).toBeNull();
    expect(h.logoutSession).toHaveBeenCalledWith('tok');
    expect(h.signOut).toHaveBeenCalled();
    expect(auth.currentRole).toBeNull();
  });
  it('switch role keeps the hospital: Step 2 opens with the code locked, role filters reset', async () => {
    session();
    render(<App />);
    await screen.findByText('SHELL for reception');
    act(() => { ws.setNursingBifurcation('Cardiology'); ws.setLabCategoryFilter('Billing'); });
    act(() => shellSpy.mock.calls.at(-1)[0].switchRole());
    expect(await screen.findByText('Facility Staff & Role Login')).toBeTruthy();
    expect(screen.getByLabelText('Hospital ID (locked)').value).toBe('CHC-DHU-01');
    expect(auth.currentRole.hospitalId).toBe('H1');
    expect(auth.currentRole.role).toBeNull();
    expect(ws.nursingBifurcation).toBe('All');
    expect(ws.labCategoryFilter).toBe('All');
    expect(h.logoutSession).toHaveBeenCalledWith('tok');
  });
  it('doctor role presets: a restored doctor session pre-selects that doctor in the doctor filters', async () => {
    localStorage.setItem(SESSION_KEY, JSON.stringify({ currentRole: { role: 'doctor', doctorName: 'Dr Duty', hospitalId: 'H1', tabs: ['doctor'] }, activeTab: 'doctor' }));
    render(<App />);
    await screen.findByText('SHELL for doctor');
    await waitFor(() => expect(ws.doctorTabDoctorFilter).toBe('Dr Duty'));
    expect(ws.reviewDoctorFilter).toBe('Dr Duty');
    expect(ws.ipdDoctorFilter).toBe('Dr Duty');
  });
});
