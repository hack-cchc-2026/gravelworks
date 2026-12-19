import { describe, expect, it } from 'vitest';
import type { Condition } from '../api/types';
import { areValidQuantities } from '../domain/quantityMatrix';
import { COLOR_PALETTE, defaultColor, readableOn } from './catalog';
import {
  type ConditionForm,
  formFromCondition,
  isSubmittable,
  missingVolumeDimensions,
  newForm,
  nextQuantity,
  quantityTypeOptions,
  sameForm,
  toCreateInput,
  toPatch,
  validateForm,
  withKind,
  withQuantityType,
} from './form';

const stored: Condition = {
  id: 'c1',
  project_id: 'p1',
  name: 'Muro perimetral',
  kind: 'linear',
  color: '#D9480F',
  height_in: 94.488,
  width_in: null,
  depth_in: null,
  diameter_in: null,
  slope_pct: 0,
  drop_run_in: null,
  quantities: [
    { type: 'lineLength', uom: 'LM' },
    { type: 'surfaceAreaSingleSide', uom: 'SM' },
  ],
  notes: null,
  sort_index: 0,
};

const submittable = (form: ConditionForm) => isSubmittable(form, validateForm(form));

describe('palette', () => {
  it('has 20 colours and picks one by how many conditions exist', () => {
    expect(COLOR_PALETTE).toHaveLength(20);
    expect(defaultColor(0)).toBe('#E0274F');
    expect(defaultColor(21)).toBe('#41B74F');
  });

  it('picks a readable icon colour', () => {
    expect(readableOn('#FAE738')).toBe('var(--color-text)');
    expect(readableOn('#150073')).toBe('var(--color-text-inverse)');
  });
});

describe('new condition', () => {
  it('proposes the metric quantity of each kind', () => {
    expect(newForm('linear', 0).quantities).toEqual([{ type: 'lineLength', uom: 'LM' }]);
    expect(newForm('area', 0).quantities).toEqual([{ type: 'areaNoBackouts', uom: 'SM' }]);
    expect(newForm('count', 0).quantities).toEqual([{ type: 'count', uom: 'EA' }]);
  });

  it('always sends quantities and only the dimensions of its kind', () => {
    const form = { ...newForm('area', 3), name: '  Radier  ' };
    form.dimensions.height_in = 3.937;
    form.dimensions.width_in = 10;
    expect(toCreateInput(form)).toEqual({
      name: 'Radier',
      kind: 'area',
      color: COLOR_PALETTE[3],
      quantities: [{ type: 'areaNoBackouts', uom: 'SM' }],
      notes: null,
      height_in: 3.937,
      slope_pct: 0,
    });
  });

  it('sends no slope for a count', () => {
    const input = toCreateInput({ ...newForm('count', 0), name: 'Luminarias' });
    expect('slope_pct' in input).toBe(false);
    expect(Object.keys(input)).toEqual(
      expect.arrayContaining(['width_in', 'height_in', 'depth_in', 'diameter_in']),
    );
  });

  it('resets dimensions and quantities when the kind changes', () => {
    const linear = { ...newForm('linear', 0), name: 'Solera', slopeText: '2' };
    linear.dimensions.width_in = 6;
    const area = withKind(linear, 'area');
    expect(area.name).toBe('Solera');
    expect(area.dimensions.width_in).toBeNull();
    expect(area.slopeText).toBe('');
    expect(area.quantities).toEqual([{ type: 'areaNoBackouts', uom: 'SM' }]);
  });
});

describe('quantities', () => {
  it('does not offer the perimeters of an area with a slope', () => {
    expect(quantityTypeOptions('area', 0)).toContain('areaPerimeter');
    expect(quantityTypeOptions('area', 2)).not.toContain('areaPerimeter');
    expect(quantityTypeOptions('area', -2)).not.toContain('areaPerimeterNoBackouts');
    expect(quantityTypeOptions('area', 2)).toContain('volume');
  });

  it('never lets a perimeter chosen before the slope be sent', () => {
    const form: ConditionForm = {
      ...newForm('area', 0),
      name: 'Rampa',
      quantities: [
        { type: 'areaNoBackouts', uom: 'SM' },
        { type: 'areaPerimeter', uom: 'LM' },
      ],
    };
    expect(submittable(form)).toBe(true);

    const sloped = { ...form, slopeText: '8' };
    const issues = validateForm(sloped);
    expect(issues.quantities[0]).toBeNull();
    expect(issues.quantities[1]).toMatch(/pendiente/);
    expect(submittable(sloped)).toBe(false);
    expect(areValidQuantities('area', sloped.quantities, 8)).toBe(false);
  });

  it('keeps the unit when the new type is of the same family, and resets it otherwise', () => {
    expect(withQuantityType('linear', { type: 'surfaceAreaSingleSide', uom: 'SF' }, 'surfaceAreaBothSides')).toEqual({
      type: 'surfaceAreaBothSides',
      uom: 'SF',
    });
    expect(withQuantityType('linear', { type: 'lineLength', uom: 'LM' }, 'volume')).toEqual({ type: 'volume', uom: 'M3' });
  });

  it('proposes a type that is not used yet, up to three', () => {
    const form = newForm('linear', 0);
    const second = nextQuantity(form);
    expect(second).toEqual({ type: 'surfaceAreaSingleSide', uom: 'SM' });
    form.quantities.push(second!, { type: 'volume', uom: 'M3' });
    expect(nextQuantity(form)).toBeNull();
  });

  it('rejects a repeated quantity', () => {
    const form: ConditionForm = {
      ...newForm('count', 0),
      name: 'Pilares',
      quantities: [
        { type: 'count', uom: 'EA' },
        { type: 'count', uom: 'EA' },
      ],
    };
    expect(validateForm(form).quantities).toEqual([null, 'Esta cantidad está repetida.']);
    expect(submittable(form)).toBe(false);
  });

  it('names the dimensions a volume is missing, with the label of the kind', () => {
    const linear: ConditionForm = { ...newForm('linear', 0), quantities: [{ type: 'volume', uom: 'M3' }] };
    expect(missingVolumeDimensions(linear)).toEqual(['Espesor', 'Alto']);
    linear.dimensions.width_in = 8;
    linear.dimensions.height_in = 0;
    expect(missingVolumeDimensions(linear)).toEqual(['Alto']);
    linear.dimensions.height_in = 96;
    expect(missingVolumeDimensions(linear)).toEqual([]);

    const area: ConditionForm = { ...newForm('area', 0), quantities: [{ type: 'volume', uom: 'M3' }] };
    expect(missingVolumeDimensions(area)).toEqual(['Espesor']);
    expect(missingVolumeDimensions(newForm('area', 0))).toEqual([]);
  });
});

describe('validation', () => {
  it('needs a name', () => {
    expect(submittable(newForm('linear', 0))).toBe(false);
    expect(submittable({ ...newForm('linear', 0), name: '   ' })).toBe(false);
    expect(submittable({ ...newForm('linear', 0), name: 'Muro' })).toBe(true);
  });

  it('flags a dimension or a slope that is not a number', () => {
    const form = { ...newForm('linear', 0), name: 'Muro', slopeText: 'abc' };
    form.dimensions.height_in = Number.NaN;
    form.dimensions.width_in = -2;
    const issues = validateForm(form);
    expect(issues.dimensions).toEqual({ height_in: 'Ingresa un número.', width_in: 'No puede ser negativo.' });
    expect(issues.slope).toBe('Ingresa un número.');
    expect(isSubmittable(form, issues)).toBe(false);
  });

  it('accepts a negative slope', () => {
    expect(submittable({ ...newForm('linear', 0), name: 'Rampa', slopeText: '-2,5' })).toBe(true);
  });
});

describe('editing', () => {
  it('sends nothing when nothing changed', () => {
    expect(toPatch(formFromCondition(stored), stored)).toEqual({});
  });

  it('sends only what changed and never the kind', () => {
    const form = formFromCondition(stored);
    form.name = 'Muro norte';
    form.dimensions.width_in = 6;
    form.notes = ' Hormigón H25 ';
    const patch = toPatch(form, stored);
    expect(patch).toEqual({ name: 'Muro norte', width_in: 6, notes: 'Hormigón H25' });
    expect('kind' in patch).toBe(false);
    expect('height_in' in patch).toBe(false);
  });

  it('sends the quantities when one changes', () => {
    const form = formFromCondition(stored);
    form.quantities[1] = { type: 'surfaceAreaBothSides', uom: 'SM' };
    expect(toPatch(form, stored)).toEqual({
      quantities: [
        { type: 'lineLength', uom: 'LM' },
        { type: 'surfaceAreaBothSides', uom: 'SM' },
      ],
    });
  });

  it('does not rewrite a slope that was only shown rounded', () => {
    const sloped = { ...stored, slope_pct: 2.123456789 };
    const form = formFromCondition(sloped);
    expect(form.slopeText).toBe('2,1235');
    expect(toPatch(form, sloped)).toEqual({});
    expect(toPatch({ ...form, slopeText: '3' }, sloped)).toEqual({ slope_pct: 3 });
    expect(toPatch({ ...form, slopeText: '' }, sloped)).toEqual({ slope_pct: 0 });
  });

  it('clears a dimension with null', () => {
    const form = formFromCondition(stored);
    form.dimensions.height_in = null;
    expect(toPatch(form, stored)).toEqual({ height_in: null });
  });
});

describe('unsaved changes', () => {
  it('sees no change in a form that was only opened', () => {
    expect(sameForm(newForm('linear', 2), newForm('linear', 2))).toBe(true);
    expect(sameForm(formFromCondition(stored), formFromCondition(stored))).toBe(true);
  });

  it('sees every kind of change', () => {
    const base = formFromCondition(stored);
    expect(sameForm({ ...base, name: 'Muro norte' }, base)).toBe(false);
    expect(sameForm({ ...base, color: '#41B74F' }, base)).toBe(false);
    expect(sameForm({ ...base, slopeText: '2' }, base)).toBe(false);
    expect(sameForm({ ...base, notes: 'x' }, base)).toBe(false);
    expect(sameForm({ ...base, dimensions: { ...base.dimensions, width_in: 6 } }, base)).toBe(false);
    expect(sameForm({ ...base, quantities: base.quantities.slice(0, 1) }, base)).toBe(false);
    expect(sameForm({ ...base, quantities: [base.quantities[0], { type: 'volume', uom: 'M3' }] }, base)).toBe(false);
    expect(sameForm(withKind(newForm('linear', 0), 'area'), newForm('linear', 0))).toBe(false);
  });

  it('counts a text that is not a number as a change, and the same value typed again as none', () => {
    const base = formFromCondition(stored);
    expect(sameForm({ ...base, dimensions: { ...base.dimensions, depth_in: Number.NaN } }, base)).toBe(false);
    expect(sameForm({ ...base, dimensions: { ...base.dimensions, height_in: 94.488 } }, base)).toBe(true);
  });
});
