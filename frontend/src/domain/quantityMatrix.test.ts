import { describe, expect, it } from 'vitest';
import {
  areValidQuantities,
  BACKEND_DEFAULT_QUANTITY,
  isValidQuantity,
  MAX_QUANTITIES,
  METRIC_DEFAULT_QUANTITY,
  parseQkey,
  qkey,
  QUANTITY_TYPES,
  UOM_LABEL,
  uomFamily,
  UOMS_BY_FAMILY,
} from './quantityMatrix';
import type { ConditionKind } from '../api/types';

const kinds: ConditionKind[] = ['linear', 'area', 'count'];

describe('qkey and parseQkey', () => {
  it('joins type and unit with a dot and splits them back', () => {
    expect(qkey({ type: 'lineLength', uom: 'LM' })).toBe('lineLength.LM');
    expect(parseQkey('lineLength.LM')).toEqual({ type: 'lineLength', uom: 'LM' });
    expect(parseQkey(qkey({ type: 'surfaceAreaSingleSide', uom: 'SM' }))).toEqual({ type: 'surfaceAreaSingleSide', uom: 'SM' });
  });

  it('splits at the last dot, so the unit is always the last piece', () => {
    expect(parseQkey('a.b.EA')).toEqual({ type: 'a.b', uom: 'EA' });
  });

  it('a key without a dot is a type with no unit', () => {
    expect(parseQkey('count')).toEqual({ type: 'count', uom: '' });
    expect(parseQkey('')).toEqual({ type: '', uom: '' });
  });
});

describe('uomFamily', () => {
  it('gives the family of a quantity of that kind', () => {
    expect(uomFamily('linear', 'lineLength')).toBe('length');
    expect(uomFamily('area', 'areaNoBackouts')).toBe('area');
    expect(uomFamily('count', 'count')).toBe('count');
    expect(uomFamily('count', 'volume')).toBe('volume');
  });

  it('is null for a type the kind does not have', () => {
    expect(uomFamily('linear', 'areaNoBackouts')).toBeNull();
    expect(uomFamily('count', 'lineLength')).toBeNull();
    expect(uomFamily('area', '')).toBeNull();
  });
});

describe('isValidQuantity', () => {
  it('accepts the metric and the imperial units of the family', () => {
    expect(isValidQuantity('linear', { type: 'lineLength', uom: 'LM' })).toBe(true);
    expect(isValidQuantity('linear', { type: 'lineLength', uom: 'LF' })).toBe(true);
    expect(isValidQuantity('area', { type: 'areaNoBackouts', uom: 'SM' })).toBe(true);
    expect(isValidQuantity('count', { type: 'count', uom: 'EA' })).toBe(true);
  });

  it('rejects a unit of another family', () => {
    expect(isValidQuantity('linear', { type: 'lineLength', uom: 'SM' })).toBe(false);
    expect(isValidQuantity('area', { type: 'areaNoBackouts', uom: 'M3' })).toBe(false);
    expect(isValidQuantity('count', { type: 'count', uom: 'LM' })).toBe(false);
    expect(isValidQuantity('linear', { type: 'lineLength', uom: '' })).toBe(false);
  });

  it('rejects a type the kind does not have', () => {
    expect(isValidQuantity('linear', { type: 'count', uom: 'EA' })).toBe(false);
    expect(isValidQuantity('count', { type: 'areaPerimeter', uom: 'LM' })).toBe(false);
  });

  it('the perimeter of an area is not allowed with a slope, whatever its sign', () => {
    const perimeter = { type: 'areaPerimeter', uom: 'LM' };
    expect(isValidQuantity('area', perimeter, 0)).toBe(true);
    expect(isValidQuantity('area', perimeter)).toBe(true);
    expect(isValidQuantity('area', perimeter, 5)).toBe(false);
    expect(isValidQuantity('area', perimeter, -5)).toBe(false);
    expect(isValidQuantity('area', { type: 'areaPerimeterNoBackouts', uom: 'LF' }, 2)).toBe(false);
  });

  it('a slope does not affect the other quantities', () => {
    expect(isValidQuantity('area', { type: 'areaNoBackouts', uom: 'SM' }, 10)).toBe(true);
    expect(isValidQuantity('linear', { type: 'lineLength', uom: 'LM' }, 10)).toBe(true);
  });

  it('answers false, and does not throw, for a type that names an Object.prototype member', () => {
    for (const type of ['constructor', 'toString', 'hasOwnProperty', '__proto__']) {
      for (const kind of kinds) expect(isValidQuantity(kind, { type, uom: 'LM' }), `${kind} ${type}`).toBe(false);
    }
    expect(areValidQuantities('linear', [{ type: 'constructor', uom: 'LM' }])).toBe(false);
    expect(uomFamily('linear', 'toString')).toBeNull();
  });
});

describe('areValidQuantities', () => {
  const length = { type: 'lineLength', uom: 'LM' };
  const area = { type: 'surfaceAreaSingleSide', uom: 'SM' };
  const count = { type: 'segmentCount', uom: 'EA' };
  const volume = { type: 'volume', uom: 'M3' };

  it('needs at least one and at most three quantities', () => {
    expect(MAX_QUANTITIES).toBe(3);
    expect(areValidQuantities('linear', [])).toBe(false);
    expect(areValidQuantities('linear', [length])).toBe(true);
    expect(areValidQuantities('linear', [length, area, count])).toBe(true);
    expect(areValidQuantities('linear', [length, area, count, volume])).toBe(false);
  });

  it('one invalid quantity invalidates the list', () => {
    expect(areValidQuantities('linear', [length, { type: 'lineLength', uom: 'EA' }])).toBe(false);
  });

  it('applies the slope to every quantity', () => {
    const perimeter = { type: 'areaPerimeter', uom: 'LM' };
    expect(areValidQuantities('area', [{ type: 'areaNoBackouts', uom: 'SM' }, perimeter], 0)).toBe(true);
    expect(areValidQuantities('area', [{ type: 'areaNoBackouts', uom: 'SM' }, perimeter], 3)).toBe(false);
  });
});

describe('the tables', () => {
  it('every default quantity is valid for its kind, and the metric ones use metric units', () => {
    for (const kind of kinds) {
      expect(isValidQuantity(kind, BACKEND_DEFAULT_QUANTITY[kind]), `backend ${kind}`).toBe(true);
      expect(isValidQuantity(kind, METRIC_DEFAULT_QUANTITY[kind]), `metric ${kind}`).toBe(true);
    }
    expect(METRIC_DEFAULT_QUANTITY.linear.uom).toBe('LM');
    expect(METRIC_DEFAULT_QUANTITY.area.uom).toBe('SM');
    expect(BACKEND_DEFAULT_QUANTITY.linear.uom).toBe('LF');
  });

  it('every unit of every family has a label, with metric first', () => {
    for (const uoms of Object.values(UOMS_BY_FAMILY)) {
      for (const uom of uoms) expect(UOM_LABEL[uom], uom).toBeTruthy();
    }
    expect(UOMS_BY_FAMILY.length[0]).toBe('LM');
    expect(UOMS_BY_FAMILY.area[0]).toBe('SM');
    expect(UOMS_BY_FAMILY.volume[0]).toBe('M3');
  });

  it('every type of every kind belongs to a known family', () => {
    for (const kind of kinds) {
      for (const family of Object.values(QUANTITY_TYPES[kind])) expect(UOMS_BY_FAMILY[family]).toBeDefined();
    }
  });

  it('labels the units with their symbol', () => {
    expect(UOM_LABEL).toMatchObject({ LM: 'm', SM: 'm²', M3: 'm³', EA: 'un', LF: 'ft', SF: 'ft²', CY: 'yd³' });
  });
});
