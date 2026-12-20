// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { sheetChipLabel } from './sheetLabel';

describe('sheetChipLabel', () => {
  it('keeps the code and the revision of the name, as written', () => {
    expect(sheetChipLabel('A-101 Planta piso tipo (rev. A)')).toBe('A-101 · A');
    expect(sheetChipLabel('A-101 Planta piso tipo (rev. B)')).toBe('A-101 · B');
    expect(sheetChipLabel('A-101 rev. B')).toBe('A-101 · B');
    expect(sheetChipLabel('E-201 Fundaciones REV 2')).toBe('E-201 · 2');
  });

  it('is only the code when the name has no revision', () => {
    expect(sheetChipLabel('A-102')).toBe('A-102');
    expect(sheetChipLabel('  A-102 Planta cubierta ')).toBe('A-102');
    expect(sheetChipLabel('A-201 Revestimientos')).toBe('A-201');
  });
});
