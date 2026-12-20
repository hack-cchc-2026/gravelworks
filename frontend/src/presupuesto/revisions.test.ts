// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { compareRevision, latestSheets, parseSheetName } from './revisions';

const sheet = (name: string) => ({ name });

describe('parseSheetName', () => {
  it('splits the revision from the name of the drawing', () => {
    expect(parseSheetName('A-101 Planta piso tipo (rev. B)')).toEqual({ base: 'A-101 Planta piso tipo', rev: 'B' });
    expect(parseSheetName('A-101 (Rev 2)')).toEqual({ base: 'A-101', rev: '2' });
    expect(parseSheetName('E-201 Planta de fundaciones')).toEqual({ base: 'E-201 Planta de fundaciones', rev: null });
  });
});

describe('compareRevision', () => {
  it('orders letters, numbers and no revision', () => {
    expect(compareRevision('B', 'A')).toBeGreaterThan(0);
    expect(compareRevision('AA', 'Z')).toBeGreaterThan(0);
    expect(compareRevision('10', '2')).toBeGreaterThan(0);
    expect(compareRevision('A', null)).toBeGreaterThan(0);
    expect(compareRevision(null, null)).toBe(0);
  });
});

describe('latestSheets', () => {
  it('keeps only the newest revision of each drawing, in sheet order', () => {
    const sheets = [sheet('A-101 Planta (rev. A)'), sheet('A-101 Planta (rev. B)'), sheet('E-201 Fundaciones'), sheet('A-102 Cortes (rev. C)'), sheet('A-102 Cortes (rev. B)')];
    expect(latestSheets(sheets).map((s) => s.name)).toEqual(['A-101 Planta (rev. B)', 'E-201 Fundaciones', 'A-102 Cortes (rev. C)']);
  });

  it('keeps every sheet that has no revision', () => {
    expect(latestSheets([sheet('A-1'), sheet('A-2')])).toHaveLength(2);
  });
});
