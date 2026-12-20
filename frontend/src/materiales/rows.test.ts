// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { ItemRow } from '../itemizado/rows';
import { baseChange, buildMateriales, defaultUnit, formatAmount } from './rows';
import type { MaterialItem } from './store';

const row = (conditionId: string, name: string, qkey: string, uom: string, value: number | null, pending: string | null = null): ItemRow => ({
  key: `${conditionId}|${qkey}`,
  conditionId,
  name,
  color: '#123456',
  kind: 'linear',
  qkey,
  quantityName: qkey,
  uom,
  value,
  sheets: [],
  pending,
});

const ROWS: ItemRow[] = [
  row('muro', 'Muro', 'lineLength.LM', 'LM', 88.4),
  row('muro', 'Muro', 'surfaceAreaSingleSide.SM', 'SM', 212.16),
  row('muro', 'Muro', 'volume.M3', 'M3', 42.4321),
  row('losa', 'Losa', 'areaBackouts.SM', 'SM', 380),
  row('losa', 'Losa', 'volume.M3', 'M3', 57),
  row('cielo', 'Cielo', 'areaNoBackouts.SM', 'SM', null, 'Falta fijar la escala en A-102'),
  row('puertas', 'Puertas', 'count.EA', 'EA', 24),
];

describe('defaultUnit', () => {
  it('follows the metric unit of the base', () => {
    expect(defaultUnit('M3')).toBe('m³');
    expect(defaultUnit('SM')).toBe('m²');
    expect(defaultUnit('LM')).toBe('m');
    expect(defaultUnit('EA')).toBe('un');
    expect(defaultUnit('CY')).toBe('un');
  });
});

describe('baseChange', () => {
  const [length, surface, volume] = ROWS;
  const bases = [length, surface, volume] as ItemRow[];

  it('moves a unit nobody changed to the unit of the new base', () => {
    expect(baseChange('m', length ?? null, bases, 'volume.M3')).toEqual({ qkey: 'volume.M3', unit: 'm³' });
  });

  it('keeps a unit the person chose', () => {
    expect(baseChange('kg', volume ?? null, bases, 'surfaceAreaSingleSide.SM')).toEqual({ qkey: 'surfaceAreaSingleSide.SM' });
  });

  it('gives a unit when the old base was gone, and nothing more for an unknown base', () => {
    expect(baseChange('kg', null, bases, 'surfaceAreaSingleSide.SM')).toEqual({ qkey: 'surfaceAreaSingleSide.SM', unit: 'm²' });
    expect(baseChange('m', length ?? null, bases, 'nope')).toEqual({ qkey: 'nope' });
  });
});

describe('buildMateriales', () => {
  it('gives the list, each condition and how many materials are incomplete', () => {
    const item = (id: string, name: string, rate: number | null): MaterialItem => ({
      id, conditionId: 'losa', qkey: 'volume.M3', name, kind: 'estructural', grade: 'G25', brand: '', model: '', color: '', unit: 'm³', rate,
    });
    const { lines, partidas, incomplete } = buildMateriales({ rows: ROWS, items: [item('a', 'Hormigón', 1), item('b', 'Hormigón', null), item('c', '', 1)], losses: {}, elements: {} });
    expect(lines).toHaveLength(1);
    expect(lines[0]?.quantity).toBe(57);
    expect(partidas.map((p) => p.name)).toEqual(['Muro', 'Losa', 'Cielo', 'Puertas']);
    expect(incomplete).toBe(2);
  });
});

describe('formatAmount', () => {
  it('shows «—» for a missing amount, never a number', () => {
    expect(formatAmount(null, 'm³')).toBe('—');
    expect(formatAmount(Number.NaN, 'm³')).toBe('—');
  });

  it('writes two decimals with the decimal comma', () => {
    expect(formatAmount(3394.4, 'kg')).toBe('3.394,40');
    expect(formatAmount(0.001, 'm³')).toBe('0,00');
  });

  it('writes whole pieces without decimals', () => {
    expect(formatAmount(24, 'un')).toBe('24');
    expect(formatAmount(2.5, 'saco')).toBe('2,5');
  });
});
