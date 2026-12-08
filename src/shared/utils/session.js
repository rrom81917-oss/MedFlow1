// shared/utils/session.js
// Generic helpers. No React.
// Extracted verbatim from App.jsx (refactor Phase 1).

export const SESSION_KEY = 'medflow_session_v2';

export const loadSession = () => {
  try { return JSON.parse(localStorage.getItem(SESSION_KEY)); } catch { return null; }
};
