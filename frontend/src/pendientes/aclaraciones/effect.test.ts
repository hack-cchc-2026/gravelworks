// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { Condition, QuantityTotal } from '../../api/types';
import { CONDITIONS } from '../../itemizado/testData';
import { priceKey } from '../../itemizado/prices';
import { dimensionFactor, effectOf, enlaceEffect, projectQuantities, snapshotOf, sumCost } from './effect';
import type { Enlace } from './store';

const base = CONDITIONS[0];

/** A slab of 6 in (a round number on purpose: 6 in becomes 7,2 in, exactly 20 % more). */
const losa: Condition = {
  ...base,
  id: 'c-losa',
  name: 'Losa',
  kind: 'area',
  height_in: 6,
  quantities: [
    { type: 'areaNoBackouts', uom: 'SM' },
    { type: 'volume', uom: 'M3' },
  ],
};

const total = (conditionId: string, qkey: string, value: number | null, unmeasured = 0): QuantityTotal => ({
  condition_id: conditionId,
  name: conditionId,
  kind: 'area',
  qkey,
  total: value,
  measured_pages: value === null ? 0 : 1,
  unmeasured_pages: unmeasured,
  warnings: [],
});

const LOSA_TOTALS = [total('c-losa', 'areaNoBackouts.SM', 200), total('c-losa', 'volume.M3', 30)];

describe('dimensionFactor', () => {
  it('is 1 for a quantity that does not use a dimension, and null when one it needs is missing', () => {
    expect(dimensionFactor('area', 'areaNoBackouts', losa)).toBe(1);
    expect(dimensionFactor('area', 'volume', losa)).toBe(6);
    expect(dimensionFactor('area', 'volume', { ...losa, height_in: null })).toBeNull();
    expect(dimensionFactor('area', 'volume', { ...losa, height_in: 0 })).toBeNull();
  });

  it('multiplies the dimensions a linear partida needs', () => {
    const wall = { ...base, kind: 'linear' as const, height_in: 100, width_in: 8, depth_in: null, diameter_in: null, drop_run_in: null };
    expect(dimensionFactor('linear', 'lineLength', wall)).toBe(1);
    expect(dimensionFactor('linear', 'surfaceAreaBothSides', wall)).toBe(100);
    expect(dimensionFactor('linear', 'volume', wall)).toBe(800);
  });

  it('adds width and depth for the perimeter of a count, and takes the width as depth when there is none', () => {
    const pilar = { ...base, kind: 'count' as const, height_in: 100, width_in: 12, depth_in: null, diameter_in: null, drop_run_in: null };
    expect(dimensionFactor('count', 'countPerimeter', pilar)).toBe(24);
    expect(dimensionFactor('count', 'countPerimeter', { ...pilar, depth_in: 20 })).toBe(32);
    expect(dimensionFactor('count', 'surfaceAreaAllSides', { ...pilar, depth_in: 20 })).toBe(3200);
    expect(dimensionFactor('count', 'volume', { ...pilar, depth_in: 20 })).toBe(24000);
  });
});

describe('projectQuantities', () => {
  it('keeps the m² and raises the m³ by 20 % when the thickness goes from 15 to 18 cm', () => {
    const [area, volume] = projectQuantities(losa, 'height_in', 7.2, LOSA_TOTALS);
    expect(area).toEqual({ qkey: 'areaNoBackouts.SM', before: 200, after: 200 });
    expect(volume.before).toBe(30);
    expect(volume.after).toBeCloseTo(36, 10);
  });

  it('adds the width and the depth of a count instead of multiplying them', () => {
    const pilar: Condition = {
      ...base,
      id: 'c-pilar',
      kind: 'count',
      width_in: 10,
      depth_in: 20,
      height_in: 100,
      quantities: [{ type: 'countPerimeter', uom: 'LM' }],
    };
    const [perimeter] = projectQuantities(pilar, 'width_in', 20, [total('c-pilar', 'countPerimeter.LM', 3)]);
    // (20 + 20) / (10 + 20)
    expect(perimeter.after).toBeCloseTo(4, 10);
  });

  it('does not invent an after when the quantity is not measured, is partial, or the dimension was missing', () => {
    const [area, volume] = projectQuantities(losa, 'height_in', 7.2, [total('c-losa', 'areaNoBackouts.SM', 200, 1), total('c-losa', 'volume.M3', null)]);
    expect(area).toEqual({ qkey: 'areaNoBackouts.SM', before: 200, after: null });
    expect(volume).toEqual({ qkey: 'volume.M3', before: null, after: null });

    const [, noThickness] = projectQuantities({ ...losa, height_in: null }, 'height_in', 7.2, [total('c-losa', 'volume.M3', null)]);
    expect(noThickness.after).toBeNull();
  });

  it('treats a quantity that has no total as not measured', () => {
    expect(projectQuantities(losa, 'height_in', 7.2, [])).toEqual([
      { qkey: 'areaNoBackouts.SM', before: null, after: null },
      { qkey: 'volume.M3', before: null, after: null },
    ]);
  });
});

describe('effectOf', () => {
  const pairs = projectQuantities(losa, 'height_in', 7.2, LOSA_TOTALS);

  it('prices the difference of what is shown, only for the quantities that have a price', () => {
    const effect = effectOf(losa, pairs, { [priceKey('c-losa', 'volume.M3')]: 100000 });
    const [area, volume] = effect.rows;
    expect(area).toMatchObject({ quantityName: 'Área (sin descontar huecos)', diff: 0, price: null, costDelta: null });
    expect(volume).toMatchObject({ quantityName: 'Volumen', uom: 'M3', diff: 6, price: 100000, costDelta: 600000 });
    expect(volume.percent).toBeCloseTo(20, 10);
    expect(effect.costDelta).toBe(600000);
  });

  it('has no cost at all when nothing has a price', () => {
    const effect = effectOf(losa, pairs, {});
    expect(effect.rows.every((row) => row.costDelta === null)).toBe(true);
    expect(effect.costDelta).toBeNull();
  });

  it('is a fall when the dimension goes down, and the cost falls with it', () => {
    const smaller = projectQuantities(losa, 'height_in', 3, LOSA_TOTALS);
    const effect = effectOf(losa, smaller, { [priceKey('c-losa', 'volume.M3')]: 100000 });
    expect(effect.rows[1]).toMatchObject({ diff: -15, costDelta: -1500000 });
    expect(effect.rows[1].percent).toBeCloseTo(-50, 10);
  });

  it('has no difference nor cost where a quantity is not known', () => {
    const unknown = projectQuantities(losa, 'height_in', 7.2, [total('c-losa', 'areaNoBackouts.SM', 200), total('c-losa', 'volume.M3', null)]);
    const effect = effectOf(losa, unknown, { [priceKey('c-losa', 'volume.M3')]: 100000 });
    expect(effect.rows[1]).toMatchObject({ before: null, after: null, diff: null, costDelta: null });
  });
});

describe('enlaceEffect', () => {
  const link: Enlace = { conditionId: 'c-losa', conditionName: 'Losa', cambio: { kind: 'dimension', column: 'height_in', to: 7.2 }, applied: null };
  const prices = { [priceKey('c-losa', 'volume.M3')]: 100000 };

  it('projects a link that is not applied from the current totals', () => {
    const result = enlaceEffect(link, [losa], LOSA_TOTALS, prices);
    expect(result.from).toBe(6);
    expect(result.effect.costDelta).toBe(600000);
    expect(sumCost([result, result])).toBe(1200000);
  });

  it('uses the snapshot of an applied link, because the totals already include the change', () => {
    const snapshot = snapshotOf(enlaceEffect(link, [losa], LOSA_TOTALS, prices), '2026-12-18T10:00:00Z');
    const applied: Enlace = { ...link, applied: snapshot };
    // Now the partida has 7,2 in and the backend returns 36 m³.
    const after = { ...losa, height_in: 7.2 };
    const result = enlaceEffect(applied, [after], [total('c-losa', 'areaNoBackouts.SM', 200), total('c-losa', 'volume.M3', 36)], prices);
    expect(result.from).toBe(6);
    expect(result.effect.rows[1]).toMatchObject({ before: 30, after: expect.closeTo(36, 10), costDelta: 600000 });
  });

  it('has no rows for a note or for a partida that no longer exists', () => {
    expect(enlaceEffect({ ...link, cambio: { kind: 'revisar' } }, [losa], LOSA_TOTALS, prices).effect.rows).toEqual([]);
    const gone = enlaceEffect(link, [], LOSA_TOTALS, prices);
    expect(gone.condition).toBeNull();
    expect(gone.effect.costDelta).toBeNull();
    expect(sumCost([gone])).toBeNull();
  });
});
