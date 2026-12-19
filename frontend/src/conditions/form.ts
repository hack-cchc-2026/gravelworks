import type { Condition, ConditionInput, ConditionKind, ConditionPatch, QuantitySpec } from '../api/types';
import {
  isValidQuantity,
  MAX_QUANTITIES,
  METRIC_DEFAULT_QUANTITY,
  qkey,
  QUANTITY_TYPES,
  uomFamily,
  UOMS_BY_FAMILY,
} from '../domain/quantityMatrix';
import {
  defaultColor,
  DIMENSION_COLUMNS,
  DIMENSION_FIELDS,
  type DimensionColumn,
  HAS_SLOPE,
  VOLUME_DIMENSIONS,
} from './catalog';
import { formatDecimal, parseDecimal } from './dimensions';

/**
 * State of the condition editor and how it becomes a request. Pure: the
 * component only holds this object and renders it.
 */
export type ConditionForm = {
  name: string;
  kind: ConditionKind;
  color: string;
  /** Inches, as they will be sent. `NaN` marks a text that is not a number. */
  dimensions: Record<DimensionColumn, number | null>;
  /** Percent, as typed. */
  slopeText: string;
  quantities: QuantitySpec[];
  notes: string;
};

const SLOPE_DECIMALS = 4;

function emptyDimensions(): Record<DimensionColumn, number | null> {
  return { height_in: null, width_in: null, depth_in: null, diameter_in: null, drop_run_in: null };
}

function slopeText(slopePct: number): string {
  return slopePct === 0 ? '' : formatDecimal(slopePct, SLOPE_DECIMALS);
}

export function newForm(kind: ConditionKind, existingCount: number): ConditionForm {
  return {
    name: '',
    kind,
    color: defaultColor(existingCount),
    dimensions: emptyDimensions(),
    slopeText: '',
    quantities: [{ ...METRIC_DEFAULT_QUANTITY[kind] }],
    notes: '',
  };
}

export function formFromCondition(condition: Condition): ConditionForm {
  const dimensions = emptyDimensions();
  for (const column of DIMENSION_COLUMNS) dimensions[column] = condition[column];
  return {
    name: condition.name,
    kind: condition.kind,
    color: condition.color,
    dimensions,
    slopeText: slopeText(condition.slope_pct),
    quantities: condition.quantities.map((spec) => ({ ...spec })),
    notes: condition.notes ?? '',
  };
}

/** Only while creating: another kind has other dimensions and other quantities. */
export function withKind(form: ConditionForm, kind: ConditionKind): ConditionForm {
  if (kind === form.kind) return form;
  return {
    ...form,
    kind,
    dimensions: emptyDimensions(),
    slopeText: '',
    quantities: [{ ...METRIC_DEFAULT_QUANTITY[kind] }],
  };
}

/** Slope in percent. Empty is 0; `NaN` if the text is not a number. */
export function slopeOf(form: ConditionForm): number {
  if (!HAS_SLOPE[form.kind]) return 0;
  return parseDecimal(form.slopeText) ?? 0;
}

/** Quantity types that can be offered now (with a slope, an area has no perimeter). */
export function quantityTypeOptions(kind: ConditionKind, slopePct: number): string[] {
  return Object.keys(QUANTITY_TYPES[kind]).filter((type) => {
    const family = uomFamily(kind, type);
    return family !== null && isValidQuantity(kind, { type, uom: UOMS_BY_FAMILY[family][0] }, slopePct);
  });
}

export function uomOptions(kind: ConditionKind, type: string): readonly string[] {
  const family = uomFamily(kind, type);
  return family ? UOMS_BY_FAMILY[family] : [];
}

/** Changing the type keeps the unit when it still applies; otherwise the first of the new family (metric). */
export function withQuantityType(kind: ConditionKind, spec: QuantitySpec, type: string): QuantitySpec {
  const uoms = uomOptions(kind, type);
  return { type, uom: uoms.includes(spec.uom) ? spec.uom : (uoms[0] ?? '') };
}

/** What "add quantity" proposes: a type not used yet, or at least a pair not used yet. `null` if nothing is left. */
export function nextQuantity(form: ConditionForm): QuantitySpec | null {
  if (form.quantities.length >= MAX_QUANTITIES) return null;
  const types = quantityTypeOptions(form.kind, slopeOf(form));
  const usedTypes = new Set(form.quantities.map((spec) => spec.type));
  const usedKeys = new Set(form.quantities.map(qkey));
  const freshType = types.find((type) => !usedTypes.has(type));
  if (freshType) return { type: freshType, uom: uomOptions(form.kind, freshType)[0] };
  for (const type of types) {
    for (const uom of uomOptions(form.kind, type)) {
      if (!usedKeys.has(qkey({ type, uom }))) return { type, uom };
    }
  }
  return null;
}

export type FormIssues = {
  nameMissing: boolean;
  dimensions: Partial<Record<DimensionColumn, string>>;
  slope: string | null;
  /** One entry per quantity row. */
  quantities: (string | null)[];
};

const NOT_A_NUMBER = 'Ingresa un número.';

export function validateForm(form: ConditionForm): FormIssues {
  const dimensions: FormIssues['dimensions'] = {};
  for (const { column } of DIMENSION_FIELDS[form.kind]) {
    const value = form.dimensions[column];
    if (value === null) continue;
    if (!Number.isFinite(value)) dimensions[column] = NOT_A_NUMBER;
    else if (value < 0) dimensions[column] = 'No puede ser negativo.';
  }

  const slope = slopeOf(form);
  const seen = new Set<string>();
  const quantities = form.quantities.map((spec): string | null => {
    const key = qkey(spec);
    const repeated = seen.has(key);
    seen.add(key);
    if (!isValidQuantity(form.kind, spec, 0)) return 'Elige una cantidad y una unidad de la lista.';
    if (!isValidQuantity(form.kind, spec, slope)) {
      return 'El perímetro no se mide con pendiente. Quita esta cantidad o deja la pendiente en 0.';
    }
    if (repeated) return 'Esta cantidad está repetida.';
    return null;
  });

  return {
    nameMissing: form.name.trim() === '',
    dimensions,
    slope: Number.isFinite(slope) ? null : NOT_A_NUMBER,
    quantities,
  };
}

export function isSubmittable(form: ConditionForm, issues: FormIssues): boolean {
  return (
    !issues.nameMissing &&
    Object.keys(issues.dimensions).length === 0 &&
    issues.slope === null &&
    form.quantities.length >= 1 &&
    form.quantities.length <= MAX_QUANTITIES &&
    issues.quantities.every((issue) => issue === null)
  );
}

/**
 * Labels of the dimensions a chosen `volume` still needs (missing or not above
 * zero). Empty when there is no volume or nothing is missing. It never blocks
 * saving: the backend answers "not measured" for that quantity.
 */
export function missingVolumeDimensions(form: ConditionForm): string[] {
  if (!form.quantities.some((spec) => spec.type === 'volume')) return [];
  return VOLUME_DIMENSIONS[form.kind]
    .filter((column) => {
      const value = form.dimensions[column];
      return value === null || !(value > 0);
    })
    .map((column) => DIMENSION_FIELDS[form.kind].find((field) => field.column === column)?.label ?? column);
}

function cleanNotes(notes: string): string | null {
  return notes.trim() === '' ? null : notes.trim();
}

/** Body of the POST. Only the columns of the kind are sent, and `quantities` always explicitly. */
export function toCreateInput(form: ConditionForm): ConditionInput {
  const input: ConditionInput = {
    name: form.name.trim(),
    kind: form.kind,
    color: form.color,
    quantities: form.quantities.map((spec) => ({ ...spec })),
    notes: cleanNotes(form.notes),
  };
  for (const { column } of DIMENSION_FIELDS[form.kind]) input[column] = form.dimensions[column];
  if (HAS_SLOPE[form.kind]) input.slope_pct = slopeOf(form);
  return input;
}

function sameQuantities(a: QuantitySpec[], b: QuantitySpec[]): boolean {
  return a.length === b.length && a.every((spec, i) => spec.type === b[i].type && spec.uom === b[i].uom);
}

/**
 * True while the form is as it was opened: closing it loses nothing. A text
 * that is not a number (`NaN`) counts as a change.
 */
export function sameForm(a: ConditionForm, b: ConditionForm): boolean {
  return (
    a.name === b.name &&
    a.kind === b.kind &&
    a.color === b.color &&
    a.slopeText === b.slopeText &&
    a.notes === b.notes &&
    sameQuantities(a.quantities, b.quantities) &&
    DIMENSION_COLUMNS.every((column) => Object.is(a.dimensions[column], b.dimensions[column]))
  );
}

/**
 * Body of the PATCH: only what the person changed. A dimension that was not
 * touched keeps its stored value (the form shows it rounded), and `kind` is
 * never part of it.
 */
export function toPatch(form: ConditionForm, original: Condition): ConditionPatch {
  const patch: ConditionPatch = {};
  const name = form.name.trim();
  if (name !== original.name) patch.name = name;
  if (form.color !== original.color) patch.color = form.color;
  for (const { column } of DIMENSION_FIELDS[form.kind]) {
    if (!Object.is(form.dimensions[column], original[column])) patch[column] = form.dimensions[column];
  }
  if (HAS_SLOPE[form.kind] && form.slopeText !== slopeText(original.slope_pct)) {
    const slope = slopeOf(form);
    if (slope !== original.slope_pct) patch.slope_pct = slope;
  }
  if (!sameQuantities(form.quantities, original.quantities)) {
    patch.quantities = form.quantities.map((spec) => ({ ...spec }));
  }
  if (form.notes !== (original.notes ?? '')) patch.notes = cleanNotes(form.notes);
  return patch;
}
