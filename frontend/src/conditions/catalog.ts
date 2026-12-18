import type { ConditionKind } from '../api/types';

/**
 * Static tables of the conditions UI: names in Spanish, which dimension each
 * kind shows and where it is stored, and the colour palette. Which quantities
 * and units are valid is NOT here: that comes from domain/quantityMatrix.
 */
export const KINDS: readonly ConditionKind[] = ['linear', 'area', 'count'];

export const KIND_LABEL: Record<ConditionKind, string> = {
  linear: 'Lineal',
  area: 'Área',
  count: 'Conteo',
};

/** Columns of a condition that hold a length, in inches. */
export type DimensionColumn = 'height_in' | 'width_in' | 'depth_in' | 'diameter_in' | 'drop_run_in';

export const DIMENSION_COLUMNS: readonly DimensionColumn[] = [
  'height_in',
  'width_in',
  'depth_in',
  'diameter_in',
  'drop_run_in',
];

export type DimensionField = { column: DimensionColumn; label: string };

/**
 * The fields of each kind, in form order. The same label can land in a
 * different column: "Espesor" is the width of a line but the height of an area.
 */
export const DIMENSION_FIELDS: Record<ConditionKind, readonly DimensionField[]> = {
  linear: [
    { column: 'width_in', label: 'Espesor' },
    { column: 'height_in', label: 'Alto' },
    { column: 'depth_in', label: 'Profundidad' },
    { column: 'diameter_in', label: 'Diámetro' },
    { column: 'drop_run_in', label: 'Largo adicional por tramo' },
  ],
  area: [{ column: 'height_in', label: 'Espesor' }],
  count: [
    { column: 'width_in', label: 'Ancho' },
    { column: 'height_in', label: 'Alto' },
    { column: 'depth_in', label: 'Profundidad' },
    { column: 'diameter_in', label: 'Diámetro' },
  ],
};

export const HAS_SLOPE: Record<ConditionKind, boolean> = { linear: true, area: true, count: false };

/** Dimensions a `volume` quantity needs to be greater than zero. */
export const VOLUME_DIMENSIONS: Record<ConditionKind, readonly DimensionColumn[]> = {
  linear: ['width_in', 'height_in'],
  area: ['height_in'],
  count: ['width_in', 'height_in'],
};

const QUANTITY_LABEL: Record<string, string> = {
  lineLength: 'Largo',
  segmentCount: 'Cantidad de tramos',
  surfaceAreaSingleSide: 'Superficie (una cara)',
  surfaceAreaBothSides: 'Superficie (ambas caras)',
  surfaceAreaAllSides: 'Superficie (todas las caras)',
  surfaceAreaTopOrBottom: 'Superficie (arriba o abajo)',
  surfaceAreaTopAndBottom: 'Superficie (arriba y abajo)',
  surfaceAreaSingleEnd: 'Superficie (un extremo)',
  surfaceAreaBothEnds: 'Superficie (ambos extremos)',
  surfaceAreaRoundDuct: 'Superficie (ducto redondo)',
  surfaceAreaSingleDepthSide: 'Superficie (una cara de fondo)',
  surfaceAreaBothDepthSides: 'Superficie (ambas caras de fondo)',
  areaBackouts: 'Área (descuenta huecos)',
  areaNoBackouts: 'Área (sin descontar huecos)',
  areaCount: 'Cantidad de áreas',
  areaPerimeter: 'Perímetro (con huecos)',
  areaPerimeterNoBackouts: 'Perímetro (sin huecos)',
  count: 'Cantidad',
  totalHeight: 'Alto total',
  countPerimeter: 'Perímetro',
  volume: 'Volumen',
};

/** Name of a quantity type for a person; an unknown type is shown as it comes. */
export function quantityLabel(type: string): string {
  return QUANTITY_LABEL[type] ?? type;
}

/** The 20 colours offered for a condition, in the order of the reference spec. */
export const COLOR_PALETTE: readonly string[] = [
  '#E0274F',
  '#41B74F',
  '#FAE738',
  '#5255D5',
  '#EF883D',
  '#9200B2',
  '#59D0F2',
  '#EE09E4',
  '#BDF452',
  '#F8BED4',
  '#56D8BC',
  '#4D9990',
  '#DDBAFD',
  '#96672B',
  '#DDAF7C',
  '#7C0C09',
  '#ADFFC4',
  '#7D8315',
  '#FCDBB3',
  '#150073',
];

/** A new condition takes the next colour of the palette, by how many already exist. */
export function defaultColor(existingCount: number): string {
  return COLOR_PALETTE[Math.max(0, existingCount) % COLOR_PALETTE.length];
}

export function sameColor(a: string, b: string): boolean {
  return a.trim().toUpperCase() === b.trim().toUpperCase();
}

/** Token for an icon drawn on top of a condition colour: dark on light colours, light on dark ones. */
export function readableOn(hex: string): string {
  const match = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex.trim());
  if (!match) return 'var(--color-text)';
  const [r, g, b] = [match[1], match[2], match[3]].map((part) => Number.parseInt(part, 16));
  const brightness = (r * 299 + g * 587 + b * 114) / 1000;
  return brightness >= 150 ? 'var(--color-text)' : 'var(--color-text-inverse)';
}
