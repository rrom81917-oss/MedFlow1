// shared/utils/whatsapp.js
// Generic helpers. No React.
// Extracted verbatim from App.jsx (refactor Phase 1).

export const buildWhatsappLink = (contact, text) => {
  const digits = (contact || '').replace(/\D/g, '');
  const withCountry = digits.length === 10 ? `91${digits}` : digits;
  return `https://wa.me/${withCountry}?text=${encodeURIComponent(text)}`;
};
