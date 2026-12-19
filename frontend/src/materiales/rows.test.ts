import { describe, expect, it } from 'vitest';
import type { ItemRow } from '../itemizado/rows';
import { baseChange, buildMateriales, defaultUnit, formatAmount, materialKey, MISSING_TEXT, tidy } from './rows';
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

let next = 0;
const item = (conditionId: string, qkey: string, name: string, grade: string, unit: MaterialItem['unit'], rate: number | null): MaterialItem => ({
  id: `i${(next += 1)}`,
  conditionId,
  qkey,
  name,
  grade,
  unit,
  rate,
});

describe('materialKey', () => {
  it('ignores case, accents and spacing', () => {
    expect(materialKey(' Hormigón  ', 'g25', 'm³')).toBe(materialKey('hormigon', 'G25', 'm³'));
  });

  it('keeps grades and units apart', () => {
    expect(materialKey('Hormigón', 'G25', 'm³')).not.toBe(materialKey('Hormigón', 'G30', 'm³'));
    expect(materialKey('Hormigón', 'G25', 'm³')).not.toBe(materialKey('Hormigón', 'G25', 'm²'));
    expect(materialKey('Hormigón', '', 'm³')).not.toBe(materialKey('Hormigón', 'G25', 'm³'));
  });
});

describe('tidy', () => {
  it('trims and collapses spaces', () => {
    expect(tidy('  Acero   A630 ')).toBe('Acero A630');
  });
});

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
  it('lists every condition with its quantities as bases, in order, even without materials', () => {
    const { partidas, totals, incomplete } = buildMateriales({ rows: ROWS, items: [], losses: {} });
    expect(partidas.map((p) => p.name)).toEqual(['Muro', 'Losa', 'Cielo', 'Puertas']);
    expect(partidas[0]?.bases.map((b) => b.qkey)).toEqual(['lineLength.LM', 'surfaceAreaSingleSide.SM', 'volume.M3']);
    expect(totals).toEqual([]);
    expect(incomplete).toBe(0);
  });

  it('multiplies the shown base quantity by the rate', () => {
    const steel = item('muro', 'volume.M3', 'Acero', 'A630', 'kg', 80);
    const { partidas } = buildMateriales({ rows: ROWS, items: [steel], losses: {} });
    // 42,4321 m³ is shown as 42,43: 42,43 × 80 = 3394,4.
    expect(partidas[0]?.lines[0]?.quantity).toBeCloseTo(3394.4, 9);
  });

  it('adds the same material and grade across conditions', () => {
    const items = [item('muro', 'volume.M3', 'Hormigón', 'G25', 'm³', 1), item('losa', 'volume.M3', 'hormigon ', 'g25', 'm³', 1)];
    const { totals } = buildMateriales({ rows: ROWS, items, losses: {} });
    expect(totals).toHaveLength(1);
    expect(totals[0]).toMatchObject({ name: 'Hormigón', grade: 'G25', unit: 'm³', partidas: ['Muro', 'Losa'], loss: 0, pending: null });
    expect(totals[0]?.subtotal).toBeCloseTo(42.43 + 57, 9);
    expect(totals[0]?.total).toBeCloseTo(42.43 + 57, 9);
  });

  it('never mixes grades or units', () => {
    const items = [
      item('muro', 'volume.M3', 'Hormigón', 'G25', 'm³', 1),
      item('losa', 'volume.M3', 'Hormigón', 'G30', 'm³', 1),
      item('losa', 'areaBackouts.SM', 'Hormigón', 'G30', 'm²', 1),
    ];
    const { totals } = buildMateriales({ rows: ROWS, items, losses: {} });
    expect(totals.map((t) => [t.grade, t.unit, t.subtotal])).toEqual([
      ['G25', 'm³', 42.43],
      ['G30', 'm²', 380],
      ['G30', 'm³', 57],
    ]);
  });

  it('applies the waste of each material to its total only', () => {
    const items = [item('losa', 'volume.M3', 'Hormigón', 'G25', 'm³', 1), item('puertas', 'count.EA', 'Puerta', '', 'un', 1)];
    const losses = { [materialKey('Hormigón', 'G25', 'm³')]: 5 };
    const { totals } = buildMateriales({ rows: ROWS, items, losses });
    const concrete = totals.find((t) => t.name === 'Hormigón');
    const doors = totals.find((t) => t.name === 'Puerta');
    expect(concrete).toMatchObject({ subtotal: 57, loss: 5 });
    expect(concrete?.total).toBeCloseTo(59.85, 9);
    expect(doors).toMatchObject({ subtotal: 24, loss: 0, total: 24 });
  });

  it('shows no total, only the reason, when one base is not measured', () => {
    const items = [item('losa', 'areaBackouts.SM', 'Cerámica', '', 'm²', 1.05), item('cielo', 'areaNoBackouts.SM', 'Cerámica', '', 'm²', 1.05)];
    const { partidas, totals } = buildMateriales({ rows: ROWS, items, losses: { [materialKey('Cerámica', '', 'm²')]: 10 } });
    expect(totals[0]).toMatchObject({ subtotal: null, total: null, pending: 'Cielo: Falta fijar la escala en A-102' });
    const cielo = partidas.find((p) => p.name === 'Cielo');
    expect(cielo?.lines[0]).toMatchObject({ quantity: null, missing: null, pending: 'Falta fijar la escala en A-102' });
    // The measured line still shows its own amount.
    expect(partidas.find((p) => p.name === 'Losa')?.lines[0]?.quantity).toBeCloseTo(399, 9);
  });

  it('treats a base without value and without reason as not measured', () => {
    const rows = [row('x', 'X', 'volume.M3', 'M3', null)];
    const { partidas, totals } = buildMateriales({ rows, items: [item('x', 'volume.M3', 'Hormigón', '', 'm³', 1)], losses: {} });
    expect(partidas[0]?.lines[0]?.pending).toBe('Sin medir');
    expect(totals[0]?.total).toBeNull();
  });

  it('joins the reasons of several pending conditions once each', () => {
    const rows = [
      row('a', 'A', 'volume.M3', 'M3', null, 'Falta fijar la escala en A-102'),
      row('b', 'B', 'volume.M3', 'M3', null, 'Falta una dimensión'),
    ];
    const items = [
      item('a', 'volume.M3', 'Hormigón', '', 'm³', 1),
      item('a', 'volume.M3', 'Hormigón', '', 'm³', 1),
      item('b', 'volume.M3', 'Hormigón', '', 'm³', 1),
    ];
    const { totals } = buildMateriales({ rows, items, losses: {} });
    expect(totals[0]?.pending).toBe('A: Falta fijar la escala en A-102. B: Falta una dimensión');
    expect(totals[0]?.partidas).toEqual(['A', 'B']);
  });

  it('leaves incomplete materials out of the totals and counts them', () => {
    const items = [
      item('losa', 'volume.M3', '  ', 'G25', 'm³', 1),
      item('losa', 'volume.M3', 'Hormigón', 'G25', 'm³', null),
      item('losa', 'gone.M3', 'Hormigón', 'G25', 'm³', 1),
      item('losa', 'volume.M3', 'Hormigón', 'G25', 'm³', 1),
    ];
    const { partidas, totals, incomplete } = buildMateriales({ rows: ROWS, items, losses: {} });
    expect(partidas[1]?.lines.map((l) => l.missing)).toEqual(['name', 'rate', 'base', null]);
    expect(partidas[1]?.lines.slice(0, 3).every((l) => l.quantity === null)).toBe(true);
    expect(incomplete).toBe(3);
    expect(totals).toHaveLength(1);
    expect(totals[0]?.subtotal).toBe(57);
    expect(MISSING_TEXT.rate).toBe('Falta el rendimiento');
  });

  it('even an incomplete material of a pending base says what is missing, not why the base is pending', () => {
    const { partidas } = buildMateriales({ rows: ROWS, items: [item('cielo', 'areaNoBackouts.SM', 'Yeso', '', 'm²', null)], losses: {} });
    expect(partidas[2]?.lines[0]).toMatchObject({ missing: 'rate', pending: null });
  });

  it('drops materials of conditions that no longer exist', () => {
    const { partidas, totals, incomplete } = buildMateriales({ rows: ROWS, items: [item('borrada', 'volume.M3', 'Hormigón', '', 'm³', 1)], losses: {} });
    expect(partidas.flatMap((p) => p.lines)).toEqual([]);
    expect(totals).toEqual([]);
    expect(incomplete).toBe(0);
  });

  it('a rate of zero is complete and adds zero', () => {
    const { totals } = buildMateriales({ rows: ROWS, items: [item('losa', 'volume.M3', 'Hormigón', '', 'm³', 0)], losses: {} });
    expect(totals[0]).toMatchObject({ subtotal: 0, total: 0 });
  });

  it('sorts the totals by name, then grade with numbers in order, then unit', () => {
    const items = [
      item('losa', 'volume.M3', 'Hormigón', 'G30', 'm³', 1),
      item('losa', 'volume.M3', 'Acero', 'A630', 'kg', 80),
      item('muro', 'volume.M3', 'Hormigón', 'G5', 'm³', 1),
    ];
    const { totals } = buildMateriales({ rows: ROWS, items, losses: {} });
    expect(totals.map((t) => `${t.name} ${t.grade}`)).toEqual(['Acero A630', 'Hormigón G5', 'Hormigón G30']);
  });

  it('keeps the waste of a material when its spelling changes but not its key', () => {
    const losses = { [materialKey('hormigon', 'g25', 'm³')]: 3 };
    const { totals } = buildMateriales({ rows: ROWS, items: [item('losa', 'volume.M3', 'Hormigón', 'G25', 'm³', 1)], losses });
    expect(totals[0]?.loss).toBe(3);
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
