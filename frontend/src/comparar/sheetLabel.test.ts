// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { shortSheetName } from './sheetLabel';

describe('shortSheetName', () => {
  it('keeps the code and the first word after it', () => {
    expect(shortSheetName('ARQ-01 Plantas 1er y 2do piso, mansarda')).toBe('ARQ-01 Plantas');
  });

  it('keeps the revision at the end, where two versions of a sheet differ', () => {
    expect(shortSheetName('A-101 Planta piso tipo (rev. A)')).toBe('A-101 Planta (rev. A)');
    expect(shortSheetName('A-101 Planta piso tipo (rev. B)')).toBe('A-101 Planta (rev. B)');
  });

  it('leaves a short name as it is, and drops a comma left at the end', () => {
    expect(shortSheetName('E-02 Fundaciones')).toBe('E-02 Fundaciones');
    expect(shortSheetName('Planta, cortes y elevaciones')).toBe('Planta');
  });
});
