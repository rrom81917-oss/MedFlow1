// shared/utils/sha256.js
// Generic helpers. No React.
// Extracted verbatim from App.jsx (refactor Phase 1).

export const sha256 = async (text) => {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
};
