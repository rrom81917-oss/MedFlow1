// shared/ui/toast.js
// Fire-and-forget toast API. Safe to call from anywhere (components, hooks, services):
// it only dispatches a window event; <ToastProvider> (providers/ToastProvider.jsx) renders it.
export const TOAST_EVENT = 'app-toast';

export const showToast = (msg) =>
  window.dispatchEvent(new CustomEvent(TOAST_EVENT, { detail: String(msg) }));
