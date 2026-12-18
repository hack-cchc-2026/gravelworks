import type { PageScale } from '../../api/types';

/**
 * Known drawing scales. A scale is stored as inches of paper per real foot:
 * a metric 1:N is 12/N, an architectural 1/4" = 1'-0" is 0.25 and a civil
 * 1" = N' is 1/N, kept as the float quotient (never rounded).
 */
export type PresetGroup = 'metric' | 'architectural' | 'civil';

export type ScalePreset = {
  /** Stable key for lists and radio values. */
  id: string;
  group: PresetGroup;
  label: string;
  /** Inches of paper per real foot. */
  value: number;
};

export const PRESET_GROUP_LABEL: Record<PresetGroup, string> = {
  metric: 'Métricas',
  architectural: 'Arquitectónicas',
  civil: 'Civiles',
};

const METRIC_DENOMINATORS = [10, 20, 25, 50, 75, 100, 125, 200, 250, 500, 1000];

/** [label, value] from the smallest to the largest drawing. */
const ARCHITECTURAL: [string, number][] = [
  ['1/32" = 1\'-0"', 1 / 32],
  ['1/16" = 1\'-0"', 1 / 16],
  ['3/32" = 1\'-0"', 3 / 32],
  ['1/8" = 1\'-0"', 1 / 8],
  ['3/16" = 1\'-0"', 3 / 16],
  ['1/4" = 1\'-0"', 1 / 4],
  ['3/8" = 1\'-0"', 3 / 8],
  ['1/2" = 1\'-0"', 1 / 2],
  ['3/4" = 1\'-0"', 3 / 4],
  ['1" = 1\'-0"', 1],
  ['1-1/2" = 1\'-0"', 1.5],
  ['3" = 1\'-0"', 3],
];

const CIVIL_FEET = [10, 20, 30, 40, 50, 60, 100];

export const PRESETS: readonly ScalePreset[] = [
  ...METRIC_DENOMINATORS.map((n) => ({ id: `m-${n}`, group: 'metric' as const, label: `1:${n}`, value: 12 / n })),
  ...ARCHITECTURAL.map(([label, value], i) => ({ id: `a-${i + 1}`, group: 'architectural' as const, label, value })),
  ...CIVIL_FEET.map((n) => ({ id: `c-${n}`, group: 'civil' as const, label: `1" = ${n}'`, value: 1 / n })),
];

export const PRESET_GROUPS: readonly PresetGroup[] = ['metric', 'architectural', 'civil'];

/** Two scale values are the same scale when they differ by less than this, relatively. */
export const SAME_SCALE_TOLERANCE = 1e-9;

export function sameScale(a: number, b: number): boolean {
  return Math.abs(a - b) <= SAME_SCALE_TOLERANCE * Math.max(Math.abs(a), Math.abs(b));
}

/** The preset with this value, if any. */
export function findPreset(value: number): ScalePreset | null {
  if (!(value > 0) || !Number.isFinite(value)) return null;
  return PRESETS.find((preset) => sameScale(preset.value, value)) ?? null;
}

/** The metric ratio of a scale: 0.25 in/ft is «1:48». N = round(12 / value). */
export function ratioLabel(value: number): string {
  return `1:${Math.round(12 / value)}`;
}

/**
 * What the toolbar shows for the scale of a sheet: the preset label, or
 * «Calibrada 1:N» for a calibrated value that is not a preset. `null` = no scale.
 */
export function scaleLabel(scale: PageScale | null): string | null {
  if (!scale || !(scale.value > 0) || !Number.isFinite(scale.value)) return null;
  const preset = findPreset(scale.value);
  if (preset) return preset.label;
  const ratio = ratioLabel(scale.value);
  return scale.source === 'calibrated' ? `Calibrada ${ratio}` : ratio;
}
