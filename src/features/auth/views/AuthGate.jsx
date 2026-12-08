// features/auth/views/AuthGate.jsx
// Login gate: UnifiedLogin (Step 1 Hospital ID -> Step 2 staff / role login, or supervisory THO / CDHO / RDD login) -> main app.
// Credentials are verified in the database (app_users RPCs); this file owns the session save/restore, logout and the role-preset filters.
// Children is a render function receiving { handleLogout, switchRole } for the app shell.
import { useState, useEffect } from 'react';
import { useAuth, useHospitalSettings, useWorkspace, usePatientActions } from '../../../providers';
import { signOut } from '../../../services/supabase/authService';
import { logoutSession } from '../../../services/supabase/appUsersRepo';
import { clearDbSession } from '../../../lib/supabaseClient';
import { ROLE_TABS, ALL_ROLE_ITEMS } from '../../../shared/constants/roles';
import { SESSION_KEY } from '../../../shared/utils/session';
import { UnifiedLogin } from '../components/UnifiedLogin';
import { AuthorityDashboard } from '../components/AuthorityDashboard';

const AUTHORITY_KEY = 'medflow_authority_v1';

export function AuthGate({ children }) {
  const { setIsLoggedIn, currentRole, setCurrentRole, authLoading } = useAuth();

  // THO / CDHO / RDD session (separate from the hospital session). Sessions saved before the token login are dropped.
  const [authority, setAuthority] = useState(() => {
    try {
      const a = JSON.parse(localStorage.getItem(AUTHORITY_KEY));
      return a?.token ? a : null;
    } catch {
      return null;
    }
  });

  const { setSettingsLoaded } = useHospitalSettings();

  const {
    setReviewDoctorFilter,
    setDoctorTabDoctorFilter,
    setNursingDoctorFilter,
    setReceptionSubTab,
    setNursingBifurcation,
    setIpdDoctorFilter,
    setIpdNurseWardFilter,
    setLabCategoryFilter,
    activeTab,
    setActiveTab,
  } = useWorkspace();

  // Staff login success (Step 2: User ID + Password verified by verify_user_login): sets the role, desk presets and session token.
  const handleUnifiedSuccess = (r) => {
    const tabs = ROLE_TABS[r.role] || [];
    const subItem = ALL_ROLE_ITEMS.find((x) => x.id === r.role);
    setSettingsLoaded(false);
    setCurrentRole({
      role: r.role,
      fullName: r.hospitalName,
      hospitalId: r.hospitalId,
      hospitalName: r.hospitalName,
      hospitalCode: r.hospitalCode,
      tabs,
      sub: subItem?.sub || null,
      doctorName: r.doctorName || null,
      nursingDept: r.nursingDept || null,
      ward: r.ward || null,
      lab: r.lab || null,
      labCategory: r.labCategory || null,
      userName: r.userName,
      userId: r.userId,
      userDbId: r.userDbId,
      appRole: r.appRole,
      token: r.token,
    });
    if (r.role === 'doctor') {
      setDoctorTabDoctorFilter(r.doctorName);
      setReviewDoctorFilter(r.doctorName);
      setIpdDoctorFilter(r.doctorName);
    }
    if (r.nursingDept) {
      setNursingBifurcation(r.nursingDept);
      setNursingDoctorFilter('All');
    }
    if (r.ward) setIpdNurseWardFilter(r.ward);
    if (r.lab) setLabCategoryFilter(r.lab === 'Lab Billing' ? 'Billing' : r.labCategory || 'All');
    if (subItem?.sub) setReceptionSubTab(subItem.sub);
    setIsLoggedIn(true);
    setActiveTab(tabs[0]);
  };

  const handleAuthoritySuccess = (a) => {
    localStorage.setItem(AUTHORITY_KEY, JSON.stringify(a));
    setAuthority(a);
  };

  const handleAuthorityLogout = () => {
    logoutSession(authority?.token);
    clearDbSession();
    localStorage.removeItem(AUTHORITY_KEY);
    setAuthority(null);
  };

  // Switch Role = sign out of this user but stay on this hospital: back to Step 2 (Facility Staff & Role Login).
  const switchRole = () => {
    logoutSession(currentRole?.token);
    clearDbSession();
    setIsLoggedIn(false);
    setCurrentRole((prev) => ({
      role: null,
      fullName: prev?.fullName,
      hospitalId: prev?.hospitalId,
      hospitalName: prev?.hospitalName,
      hospitalCode: prev?.hospitalCode,
      tabs: [],
    }));
    setIpdDoctorFilter('All');
    setNursingBifurcation('All');
    setNursingDoctorFilter('All');
    setIpdNurseWardFilter('All');
    setDoctorTabDoctorFilter('All');
    setReviewDoctorFilter('All');
    setLabCategoryFilter('All');
  };

  const { setPatients } = usePatientActions();

  const handleLogout = () => {
    logoutSession(currentRole?.token);
    clearDbSession();
    localStorage.removeItem(SESSION_KEY);
    Promise.resolve(signOut()).catch(() => {});
    setIsLoggedIn(false);
    setCurrentRole(null);
    setPatients([]);
    setIpdDoctorFilter('All');
  };

  // The server says the session is gone (logged out elsewhere / disabled / expired): back to the login screen.
  useEffect(() => {
    const onExpired = () => {
      localStorage.removeItem(SESSION_KEY);
      localStorage.removeItem(AUTHORITY_KEY);
      window.location.reload();
    };
    window.addEventListener('medflow:session-expired', onExpired);
    return () => window.removeEventListener('medflow:session-expired', onExpired);
  }, []);

  // Session save (refresh pachi pan login rahe)
  useEffect(() => {
    if (currentRole) localStorage.setItem(SESSION_KEY, JSON.stringify({ currentRole, activeTab }));
  }, [currentRole, activeTab]);

  // Refresh pachi filters pachha set karo
  useEffect(() => {
    const r = currentRole;
    if (!r?.role) return;
    if (r.role === 'doctor' || r.role === 'ipd_doctor') {
      setDoctorTabDoctorFilter(r.doctorName);
      setReviewDoctorFilter(r.doctorName);
      setIpdDoctorFilter(r.doctorName);
    }
    if (r.nursingDept) {
      setNursingBifurcation(r.nursingDept);
      setNursingDoctorFilter('All');
    }
    if (r.ward) setIpdNurseWardFilter(r.ward);
    if (r.labCategory) setLabCategoryFilter(r.labCategory);
    if (r.sub) setReceptionSubTab(r.sub);
    setIsLoggedIn(true);
  }, []);

  if (authLoading) {
    return <div className="flex h-screen items-center justify-center bg-gray-100 text-gray-500">Loading...</div>;
  }

  // 0) THO / CDHO / RDD dashboard
  if (authority) {
    return <AuthorityDashboard authority={authority} onLogout={handleAuthorityLogout} />;
  }

  // 1) Not logged in: Step 1 (Hospital ID) by default; after "Switch Role" the hospital is kept and Step 2 opens directly.
  if (!currentRole?.role) {
    const initialHospital = currentRole?.hospitalId
      ? { id: currentRole.hospitalId, name: currentRole.hospitalName, code: currentRole.hospitalCode || '' }
      : null;
    return (
      <UnifiedLogin
        key={initialHospital?.id || 'new'}
        roleTabs={ROLE_TABS}
        initialHospital={initialHospital}
        onStaff={handleUnifiedSuccess}
        onAuthority={handleAuthoritySuccess}
        onChangeHospital={() => {
          localStorage.removeItem(SESSION_KEY);
          setCurrentRole(null);
        }}
      />
    );
  }

  return children({ handleLogout, switchRole });
}
