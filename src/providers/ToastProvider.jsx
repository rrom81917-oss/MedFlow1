// providers/ToastProvider.jsx
// Owns toast state + auto-dismiss (4s). Same look and behaviour as the old inline toast in App.jsx,
// but now mounted above the whole app, so toasts also show on the login screens.
import { createContext, useContext, useEffect, useState } from 'react';
import { TOAST_EVENT, showToast } from '../shared/ui/toast';

const ToastContext = createContext(showToast);

export function ToastProvider({ children }) {
  const [msg, setMsg] = useState('');

  useEffect(() => {
    let timer;
    const handler = (e) => {
      setMsg(e.detail);
      clearTimeout(timer);
      timer = setTimeout(() => setMsg(''), 4000);
    };
    window.addEventListener(TOAST_EVENT, handler);
    return () => { window.removeEventListener(TOAST_EVENT, handler); clearTimeout(timer); };
  }, []);

  return (
    <ToastContext.Provider value={showToast}>
      {children}
      {msg && (
        <div
          role="status"
          onClick={() => setMsg('')}
          style={{ position: 'fixed', bottom: 24, right: 24, zIndex: 9999, maxWidth: 380 }}
          className="bg-slate-800 text-white text-sm px-4 py-3 rounded-lg shadow-lg cursor-pointer"
        >
          {msg}
        </div>
      )}
    </ToastContext.Provider>
  );
}

// Preferred in new components: const toast = useToast(); toast('Saved');
export const useToast = () => useContext(ToastContext);
