// shared/hooks/useUserIdAvailability.js - debounced, global (all hospitals / roles) User ID availability check.
import { useEffect, useState } from 'react';
import { checkUserIdAvailable } from '../../services/supabase/appUsersRepo';

export const USER_ID_RE = /^[A-Za-z0-9][A-Za-z0-9._@-]{2,39}$/;
export const USER_ID_TAKEN_MSG = 'This User ID is already taken. Please choose a unique User ID.';
export const USER_ID_FORMAT_MSG = 'User ID: 3-40 characters, letters / digits / . _ - @ only.';

const IDLE = { status: 'idle', message: '' };

// status: idle | invalid | checking | available | taken | error.   Submit is allowed only when status === 'available'.
// skip=true marks the value as already owned by the caller (e.g. keeping the temporary ID as the permanent one).
export function useUserIdAvailability(value, { skip = false, delay = 400 } = {}) {
  const [state, setState] = useState(IDLE);

  useEffect(() => {
    const v = (value || '').trim();
    if (!v) {
      setState(IDLE);
      return undefined;
    }
    if (!USER_ID_RE.test(v)) {
      setState({ status: 'invalid', message: USER_ID_FORMAT_MSG });
      return undefined;
    }
    if (skip) {
      setState({ status: 'available', message: '' });
      return undefined;
    }
    setState({ status: 'checking', message: 'Checking availability...' });
    let cancelled = false;
    const t = setTimeout(async () => {
      try {
        const ok = await checkUserIdAvailable(v);
        if (!cancelled) setState(ok ? { status: 'available', message: 'User ID is available' } : { status: 'taken', message: USER_ID_TAKEN_MSG });
      } catch {
        if (!cancelled) setState({ status: 'error', message: 'Could not check the User ID right now. Please try again.' });
      }
    }, delay);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [value, skip, delay]);

  return state;
}
