import type { ConditionKind, QuantitySpec } from '../api/types';

/**
 * Which quantities a condition of each kind can report, and in which units
 * (reference contract 02 §6). The backend validates this too; the UI uses it
 * to offer only valid options.
 */
export type UomFamily = 'length' | 'area' | 'volume' | 'count';

/** Metric first; the imperial units stay available. */
export const UOMS_BY_FAMILY: Record<UomFamily, readonly string[]> = {
  length: ['LM', 'LF', 'IN'],
  area: ['SM', 'SF', 'SY', 'IN2'],
  volume: ['M3', 'CY'],
  count: ['EA'],
};

export const UOM_LABEL: Record<string, string> = {
  LM: 'm',
  LF: 'ft',
  IN: 'in',
  SM: 'm²',
  SF: 'ft²',
  SY: 'yd²',
  IN2: 'in²',
  M3: 'm³',
  CY: 'yd³',
  EA: 'un',
};

export const QUANTITY_TYPES: Record<ConditionKind, Readonly<Record<string, UomFamily>>> = {
  linear: {
    lineLength: 'length',
    surfaceAreaSingleSide: 'area',
    surfaceAreaBothSides: 'area',
    surfaceAreaTopOrBottom: 'area',
    surfaceAreaTopAndBottom: 'area',
    surfaceAreaSingleEnd: 'area',
    surfaceAreaBothEnds: 'area',
    surfaceAreaRoundDuct: 'area',
    segmentCount: 'count',
    volume: 'volume',
  },
  area: {
    areaNoBackouts: 'area',
    areaBackouts: 'area',
    areaCount: 'count',
    areaPerimeter: 'length',
    areaPerimeterNoBackouts: 'length',
    volume: 'volume',
  },
  count: {
    count: 'count',
    totalHeight: 'length',
    countPerimeter: 'length',
    surfaceAreaSingleSide: 'area',
    surfaceAreaBothSides: 'area',
    surfaceAreaAllSides: 'area',
    surfaceAreaTopOrBottom: 'area',
    surfaceAreaTopAndBottom: 'area',
    surfaceAreaSingleDepthSide: 'area',
    surfaceAreaBothDepthSides: 'area',
    volume: 'volume',
  },
};

/** What the backend uses when `quantities` is omitted. */
export const BACKEND_DEFAULT_QUANTITY: Record<ConditionKind, QuantitySpec> = {
  linear: { type: 'lineLength', uom: 'LF' },
  area: { type: 'areaNoBackouts', uom: 'SF' },
  count: { type: 'count', uom: 'EA' },
};

/** What the UI proposes for a new condition: metric first. */
export const METRIC_DEFAULT_QUANTITY: Record<ConditionKind, QuantitySpec> = {
  linear: { type: 'lineLength', uom: 'LM' },
  area: { type: 'areaNoBackouts', uom: 'SM' },
  count: { type: 'count', uom: 'EA' },
};

export const MAX_QUANTITIES = 3;

export function qkey(spec: QuantitySpec): string {
  return `${spec.type}.${spec.uom}`;
}

export function parseQkey(key: string): QuantitySpec {
  const dot = key.lastIndexOf('.');
  return dot < 0 ? { type: key, uom: '' } : { type: key.slice(0, dot), uom: key.slice(dot + 1) };
}

export function uomFamily(kind: ConditionKind, type: string): UomFamily | null {
  const types = QUANTITY_TYPES[kind];
  // Own keys only: a type called "constructor" is not a quantity.
  return Object.hasOwn(types, type) ? types[type] : null;
}

/** Perimeter of an area is measured in plan, so it is not allowed with a slope. */
export function isValidQuantity(kind: ConditionKind, spec: QuantitySpec, slopePct = 0): boolean {
  const family = uomFamily(kind, spec.type);
  if (!family) return false;
  if (!UOMS_BY_FAMILY[family].includes(spec.uom)) return false;
  if (kind === 'area' && spec.type.startsWith('areaPerimeter') && slopePct !== 0) return false;
  return true;
}

export function areValidQuantities(kind: ConditionKind, specs: QuantitySpec[], slopePct = 0): boolean {
  if (specs.length < 1 || specs.length > MAX_QUANTITIES) return false;
  return specs.every((spec) => isValidQuantity(kind, spec, slopePct));
}
