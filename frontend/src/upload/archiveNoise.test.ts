// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { isArchiveNoise } from './PackagePanel';

describe('isArchiveNoise', () => {
  it('flags the metadata a Mac adds to a zip', () => {
    expect(isArchiveNoise('__MACOSX/A_Edificio/planos/._ARQ-01_Planta_Tipo.dxf')).toBe(true);
    expect(isArchiveNoise('A_Edificio/._01_Presupuesto.xlsx')).toBe(true);
    expect(isArchiveNoise('A_Edificio/.DS_Store')).toBe(true);
  });

  it('keeps the real antecedents', () => {
    expect(isArchiveNoise('A_Edificio/planos/ARQ-01_Planta_Tipo.dxf')).toBe(false);
    expect(isArchiveNoise('A_Edificio/01_Presupuesto.xlsx')).toBe(false);
  });
});
