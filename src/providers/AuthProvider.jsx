// providers/AuthProvider.jsx
// Owns "who is logged in": currentRole (hospital + role + tabs + doctor/ward/lab picks), isLoggedIn, authLoading.
// The login screens/handlers still live in App.jsx until the features/auth extraction (Phase 5/6);
// they drive this state through the setters below.
import { createContext, useContext, useMemo, useState } from 'react';
import { loadSession } from '../shared/utils/session';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [isLoggedIn, setIsLoggedIn] = useState(() => !!loadSession()?.currentRole?.role);
  const [currentRole, setCurrentRole] = useState(() => loadSession()?.currentRole || null);
  const [authLoading, setAuthLoading] = useState(false);

  const value = useMemo(
    () => ({ isLoggedIn, setIsLoggedIn, currentRole, setCurrentRole, authLoading, setAuthLoading }),
    [isLoggedIn, currentRole, authLoading]
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
