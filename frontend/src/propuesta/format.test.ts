import { describe, expect, it } from 'vitest';
import type { ItemOut } from '../api/estudio';
import { evidenceLines, formatMoney, formatQuantity, formatUnitPrice } from './format';

const item = (review: Partial<ItemOut['review']>): ItemOut => ({ id: 'i', code: '1.2', description: 'd', unit: 'ml', position: 1, review: { contributions: [], formula: null, ...review } as ItemOut['review'] });

describe('propuesta format', () => {
  it('never shows a missing figure as 0', () => {
    expect(formatQuantity(null)).toBe('pendiente');
    expect(formatMoney(null, 'CLP')).toBe('—');
    expect(formatMoney('0', 'CLP')).toBe('$ 0');
    expect(formatMoney('1234567.4', 'CLP')).toBe('$ 1.234.567');
    expect(formatMoney('179708.5343', 'UF')).toBe('179.708,53 UF');
    expect(formatMoney('12', 'UF')).toBe('12,00 UF');
  });

  it('keeps up to 4 decimals in a unit price in UF, so a small one is not rounded away', () => {
    expect(formatUnitPrice('0.043', 'UF')).toBe('0,043 UF');
    expect(formatUnitPrice('12.34567', 'UF')).toBe('12,3457 UF');
    expect(formatUnitPrice('1.6', 'UF')).toBe('1,60 UF');
    expect(formatUnitPrice('1500.4', 'CLP')).toBe('$ 1.500');
    expect(formatUnitPrice(null, 'UF')).toBe('—');
  });

  it('lists the formula and each contribution with its document and place', () => {
    const lines = evidenceLines(
      item({
        formula: 'largo * 2',
        contributions: [
          { name: 'largo', value: '75', unit: 'm', evidence: { document: 'ARQ-01.dxf', locator: 'Deslinde' } },
          { name: 'sin_evidencia', value: '2', unit: null, evidence: null },
          {},
        ],
      }),
    );
    expect(lines).toEqual(['Fórmula: largo * 2', 'largo = 75 m — ARQ-01.dxf · Deslinde', 'sin_evidencia = 2']);
    expect(evidenceLines(item({}))).toEqual([]);
  });
});
