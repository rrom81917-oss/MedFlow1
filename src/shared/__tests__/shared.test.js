import { describe, it, expect } from 'vitest';
import { esc } from '../print/escapeHtml';
import { buildWhatsappLink } from '../utils/whatsapp';
import { sha256 } from '../utils/sha256';
import { ALL_ROLE_ITEMS, ROLE_TABS } from '../constants/roles';
import { SYMPTOMS_DB, CATEGORIES } from '../constants/symptoms';

describe('shared utils', () => {
  it('esc escapes HTML and tolerates null', () => {
    expect(esc('<a href="x">&</a>')).toBe('&lt;a href="x"&gt;&amp;&lt;/a&gt;');
    expect(esc(null)).toBe('');
  });
  it('buildWhatsappLink adds +91 for 10-digit numbers', () => {
    expect(buildWhatsappLink('98765 43210', 'hi there')).toBe('https://wa.me/919876543210?text=hi%20there');
  });
  it('sha256 matches known vector', async () => {
    expect(await sha256('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });
});

describe('constants integrity', () => {
  it('every role id has tabs or is a known alias', () => {
    const missing = ALL_ROLE_ITEMS.filter(r => !ROLE_TABS[r.id] && !['ipd_ward'].includes(r.id) && !ROLE_TABS[r.id]);
    expect(missing.map(r => r.id)).toEqual([]);
  });
  it('symptom ids are unique and categories are known', () => {
    const ids = SYMPTOMS_DB.map(s => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    const known = new Set(CATEGORIES);
    const unknown = [...new Set(SYMPTOMS_DB.map(s => s.category))].filter(c => !known.has(c));
    expect(unknown).toEqual([]);
  });
});
