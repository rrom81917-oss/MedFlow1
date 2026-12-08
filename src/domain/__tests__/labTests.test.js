import { describe, it, expect } from 'vitest';
import { getTestCategory, labCategoryMatches, getTestParams, splitLabResults } from '../labTests';

describe('getTestCategory', () => {
  it.each([
    ['X-Ray Chest PA', 'Radiology'], ['USG Abdomen', 'Radiology'],
    ['CBC', 'Pathology'], ['Complete Blood Count', 'Pathology'],
    ['Serum Creatinine', 'Biochemistry'], ['LFT', 'Biochemistry'], ['Random Blood Sugar', 'Biochemistry'],
    ['Blood Culture', 'Microbiology'], ['Widal', 'Microbiology'], ['Dengue NS1', 'Microbiology'],
    ['Something unknown', 'Other'], ['', 'Other'], [undefined, 'Other'],
  ])('%s -> %s', (name, cat) => { expect(getTestCategory(name)).toBe(cat); });
});

describe('labCategoryMatches', () => {
  it('All / empty matches everything; exact category otherwise', () => {
    expect(labCategoryMatches('All', 'CBC')).toBe(true);
    expect(labCategoryMatches('', 'CBC')).toBe(true);
    expect(labCategoryMatches('Pathology', 'CBC')).toBe(true);
    expect(labCategoryMatches('Radiology', 'CBC')).toBe(false);
  });
  it("'Common Lab' = everything except Radiology", () => {
    expect(labCategoryMatches('Common Lab', 'CBC')).toBe(true);
    expect(labCategoryMatches('Common Lab', 'Something unknown')).toBe(true);
    expect(labCategoryMatches('Common Lab', 'USG Abdomen')).toBe(false);
  });
});

describe('getTestParams', () => {
  it('returns the parameter template for a known test', () => {
    const p = getTestParams('CBC');
    expect(p[0]).toMatchObject({ name: 'Hemoglobin (Hb)' });
    expect(p.length).toBeGreaterThan(3);
  });
  it('falls back to a single blank parameter for unknown tests', () => {
    expect(getTestParams('Totally unknown')).toEqual([{ name: 'Totally unknown', ref: '' }]);
  });
});
