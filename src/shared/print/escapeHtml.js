// shared/print/escapeHtml.js
// Print/PDF helpers.
// Extracted verbatim from App.jsx (refactor Phase 1).

export const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
