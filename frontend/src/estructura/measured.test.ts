// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { ItemRow } from '../itemizado/rows';
import type { Level } from '../vista3d/building/types';
import { buildingStoreys, measuredTotals } from './measured';

const row = (conditionId: string, name: string, uom: string, value: number | null, pending: string | null = null): ItemRow => ({
  key: `${conditionId}|x.${uom}`,
  conditionId,
  name,
  color: '#000',
  kind: uom === 'LM' ? 'linear' : 'area',
  qkey: `x.${uom}`,
  quantityName: '',
  uom,
  value,
  sheets: [],
  pending,
});

describe('measuredTotals', () => {
  it('adds the area of the slabs and the length of the walls, by the element of each condition', () => {
    const rows = [row('a', 'Losa piso 1', 'SM', 70), row('b', 'Losa piso 2', 'SM', 70), row('c', 'Muro de hormigón', 'LM', 40), row('d', 'Radier', 'SM', 80), row('e', 'Cielo', 'SM', 10)];
    expect(measuredTotals(rows, {})).toEqual({ slabArea: 140, wallLength: 40 });
  });

  it('a row not measured adds nothing and is not a zero: with none measured the answer is null', () => {
    const rows = [row('a', 'Losa', 'SM', null), row('c', 'Muro', 'LM', 12, 'Falta fijar la escala en A-102')];
    expect(measuredTotals(rows, {})).toEqual({ slabArea: null, wallLength: null });
  });

  it('follows the element a person moved a condition to', () => {
    expect(measuredTotals([row('e', 'Cielo', 'SM', 10)], { e: 'losas' })).toEqual({ slabArea: 10, wallLength: null });
  });

  it('counts «Losa o radier» as a slab although its name files it under fundaciones; a bare «Radier» is not one', () => {
    const rows = [row('a', 'Losa o radier', 'SM', 81.02), { ...row('a', 'Losa o radier', 'SM', 9.72), qkey: 'v.CM', uom: 'CM' }, row('d', 'Radier', 'SM', 80)];
    expect(measuredTotals(rows, {})).toEqual({ slabArea: 81.02, wallLength: null });
  });

  it('leaves out a partida named losa that a person moved to another element', () => {
    expect(measuredTotals([row('a', 'Losa o radier', 'SM', 81.02)], { a: 'otros' }).slabArea).toBeNull();
  });

  it('counts a condition once even if it has two area quantities', () => {
    expect(measuredTotals([row('a', 'Losa', 'SM', 70), { ...row('a', 'Losa', 'SM', 65), qkey: 'y.SM' }], {}).slabArea).toBe(70);
  });
});

describe('buildingStoreys', () => {
  const level = (elevation: number): Level => ({ id: String(elevation), name: 'n', pageId: 'p', zone: null, refs: [], elevation, conditionIds: null });

  it('has nothing to say without levels, and no height with only one', () => {
    expect(buildingStoreys([])).toEqual({ count: null, floorHeight: null });
    expect(buildingStoreys([level(0)])).toEqual({ count: 1, floorHeight: null });
  });

  it('counts the levels and shares the rise: 0 / 2,6 / 5,2 -> 3 levels of 2,6 m', () => {
    expect(buildingStoreys([level(0), level(2.6), level(5.2)])).toEqual({ count: 3, floorHeight: 2.6 });
  });
});
