import type { Condition, Page, Shape } from '../../api/types';
import { fold } from '../../materiales/elements';
import { formatQuantityValue, NOT_MEASURED } from '../../lib/quantities';
import { CSV_BOM, CSV_SEPARATOR, csvField } from '../../itemizado/csv';
import { slug } from '../../export/filenames';
import { metersPerPx } from '../tools/measureLabels';
import type { Room, RoomSource, Slab } from './recintos';

/*
 * The surface table of a sheet (cuadro de superficies): its rooms with area and perimeter, the doors
 * and windows by partida, and the total built. Pure, so the panel, the CSV and the copied text are
 * the same numbers. Areas and perimeters are the ones written on the plan; the doors and windows are
 * counted from the shapes of the sheet. Without a scale, every measure is null («—»), never 0.
 */

export const M_PER_INCH = 0.0254;

export type OpeningKind = 'door' | 'window';

export const OPENING_LABEL: Record<OpeningKind, string> = { door: 'Puertas', window: 'Ventanas' };

export type OpeningRow = {
  conditionId: string;
  name: string;
  color: string;
  kind: OpeningKind;
  /** Shapes of the partida on this sheet: marks of a count partida, lines of a linear one. */
  count: number;
  /** "0,90 × 2,00 m" or "alto 1,20 m", when the partida carries its size. */
  size: string | null;
  /** Sum of the lengths of a linear partida (windows drawn as lines); null for counts and without scale. */
  lengthM: number | null;
};

export type CuadroRoom = {
  id: string;
  storedKey: string | null;
  name: string | null;
  conditionName: string;
  areaM2: number | null;
  perimeterM: number | null;
};

export type Cuadro = {
  rooms: CuadroRoom[];
  /** Where the rooms come from: areas drawn by hand, the closed regions of the walls, or none. */
  source: RoomSource | null;
  /** Sum of the areas of the rooms; null when there are none measured (no scale). */
  totalAreaM2: number | null;
  totalPerimeterM: number | null;
  /** The slabs, rafts, floors and roofs: a line of their own, never added to the rooms. */
  slabs: Slab[];
  slabAreaM2: number | null;
  slabPerimeterM: number | null;
  /** The built total of the sheet: the slab surface when the sheet has slabs, otherwise the rooms. */
  builtM2: number | null;
  doors: OpeningRow[];
  windows: OpeningRow[];
  doorCount: number;
  windowCount: number;
  /** The sheet has a scale, so the measures are real. */
  scaled: boolean;
};

const OPENING_WORDS: readonly [RegExp, OpeningKind][] = [
  [/\b(puerta|puertas)\b/, 'door'],
  [/\b(ventana|ventanas)\b/, 'window'],
];

/** Whether a partida counts doors or windows, from its name ("Puertas", "Ventana de aluminio"). */
export function openingKindOf(condition: Pick<Condition, 'name' | 'kind'>): OpeningKind | null {
  if (condition.kind === 'area') return null;
  const text = fold(condition.name);
  for (const [words, kind] of OPENING_WORDS) if (words.test(text)) return kind;
  return null;
}

const metres = (value: number): string => formatQuantityValue(value, 'LM');

/** The size a partida carries, in metres: "0,90 × 2,00 m", "alto 1,20 m", "ancho 0,90 m"; null without any. */
export function openingSize(condition: Pick<Condition, 'kind' | 'width_in' | 'height_in'>): string | null {
  const width = condition.width_in && condition.width_in > 0 ? condition.width_in * M_PER_INCH : null;
  const height = condition.height_in && condition.height_in > 0 ? condition.height_in * M_PER_INCH : null;
  if (condition.kind === 'count' && width !== null && height !== null) return `${metres(width)} × ${metres(height)} m`;
  if (height !== null) return `alto ${metres(height)} m`;
  if (width !== null) return `ancho ${metres(width)} m`;
  return null;
}

function lengthOf(shape: Shape, page: Page, mpp: number): number {
  const [width, height] = [page.width_px as number, page.height_px as number];
  // A bezier is measured by its chord: the control points only bend it.
  const points = shape.type === 'lineBezier' ? [shape.points[0], shape.points[1]].filter(Boolean) : shape.points;
  let total = 0;
  for (let i = 1; i < points.length; i += 1) {
    total += Math.hypot((points[i].x - points[i - 1].x) * width, (points[i].y - points[i - 1].y) * height);
  }
  return total * mpp;
}

function openingRows(shapes: readonly Shape[], conditions: readonly Condition[], page: Page): OpeningRow[] {
  const mpp = metersPerPx(page);
  const rows: OpeningRow[] = [];
  for (const condition of [...conditions].sort((a, b) => a.sort_index - b.sort_index)) {
    const kind = openingKindOf(condition);
    if (!kind) continue;
    const own = shapes.filter((shape) => shape.condition_id === condition.id);
    const linear = condition.kind === 'linear';
    const marks = own.filter((shape) => (linear ? shape.type === 'line' || shape.type === 'lineBezier' : shape.type === 'countItem'));
    if (marks.length === 0) continue;
    rows.push({
      conditionId: condition.id,
      name: condition.name,
      color: condition.color,
      kind,
      count: marks.length,
      size: openingSize(condition),
      lengthM: linear && mpp !== null ? marks.reduce((sum, shape) => sum + lengthOf(shape, page, mpp), 0) : null,
    });
  }
  return rows;
}

const sum = (values: readonly (number | null)[]): number | null => {
  const known = values.filter((value): value is number => value !== null);
  return known.length === 0 ? null : known.reduce((total, value) => total + value, 0);
};

/** The table of a sheet, from its rooms (already named and measured) and its shapes. */
export function buildCuadro(rooms: readonly Room[], slabs: readonly Slab[], shapes: readonly Shape[], conditions: readonly Condition[], page: Page): Cuadro {
  const rows = openingRows(shapes, conditions, page);
  const doors = rows.filter((row) => row.kind === 'door');
  const windows = rows.filter((row) => row.kind === 'window');
  const count = (list: readonly OpeningRow[]) => list.reduce((total, row) => total + row.count, 0);
  const totalAreaM2 = sum(rooms.map((room) => room.areaM2));
  const slabAreaM2 = sum(slabs.map((slab) => slab.areaM2));
  const slabPerimeterM = sum(slabs.map((slab) => slab.perimeterM));
  return {
    rooms: rooms.map((room) => ({
      id: room.id,
      storedKey: room.storedKey,
      name: room.name,
      conditionName: room.conditionName,
      areaM2: room.areaM2,
      perimeterM: room.perimeterM,
    })),
    source: rooms[0]?.source ?? null,
    totalAreaM2,
    totalPerimeterM: sum(rooms.map((room) => room.perimeterM)),
    slabs: [...slabs],
    slabAreaM2,
    slabPerimeterM,
    builtM2: slabs.length > 0 ? slabAreaM2 : totalAreaM2,
    doors,
    windows,
    doorCount: count(doors),
    windowCount: count(windows),
    scaled: metersPerPx(page) !== null,
  };
}

/** "17,19" or «—». */
export const formatSquare = (value: number | null): string => formatQuantityValue(value, 'SM');
export const formatMetres = (value: number | null): string => (value === null ? NOT_MEASURED : metres(value));

/** The name of a room, or what stands in for it. */
export const roomTitle = (room: Pick<CuadroRoom, 'name'>): string => room.name ?? 'Sin nombre';

/** A number with the decimal comma and two decimals, no thousands separator, so a spreadsheet reads it as a number. */
const csvNumber = (value: number | null): string => (value === null ? '' : (Math.round(value * 100) / 100).toFixed(2).replace('.', ','));

/** The partidas of the slabs, once each: "Losa e=15 cm, Radier". */
export const slabNames = (cuadro: Pick<Cuadro, 'slabs'>): string => [...new Set(cuadro.slabs.map((slab) => slab.conditionName))].join(', ');

/** The table as CSV for a spreadsheet in Spanish: sections one under the other. */
export function cuadroCsv(cuadro: Cuadro, sheetName: string): string {
  const lines: string[][] = [
    ['Cuadro de superficies', sheetName],
    [],
    ['Recinto', 'Partida', 'Superficie (m²)', 'Perímetro (m)'],
    ...cuadro.rooms.map((room) => [roomTitle(room), room.conditionName, csvNumber(room.areaM2), csvNumber(room.perimeterM)]),
    ['Total', '', csvNumber(cuadro.totalAreaM2), csvNumber(cuadro.totalPerimeterM)],
    ...(cuadro.slabs.length > 0 ? [['Superficie de losa', slabNames(cuadro), csvNumber(cuadro.slabAreaM2), csvNumber(cuadro.slabPerimeterM)]] : []),
    [],
    ['Tipo', 'Partida', 'Cantidad', 'Tamaño', 'Largo total (m)'],
    ...[...cuadro.doors, ...cuadro.windows].map((row) => [OPENING_LABEL[row.kind], row.name, String(row.count), row.size ?? '', csvNumber(row.lengthM)]),
    ['Puertas', 'Total', String(cuadro.doorCount), '', ''],
    ['Ventanas', 'Total', String(cuadro.windowCount), '', ''],
    [],
    ['Total construido (m²)', csvNumber(cuadro.builtM2)],
  ];
  return CSV_BOM + lines.map((line) => line.map(csvField).join(CSV_SEPARATOR)).join('\r\n') + '\r\n';
}

/** The same table as text with tabs, to paste into a spreadsheet or a message. */
export function cuadroText(cuadro: Cuadro, sheetName: string): string {
  const cell = (value: number | null) => (value === null ? NOT_MEASURED : formatQuantityValue(value, 'SM'));
  const lines = [
    `Cuadro de superficies\t${sheetName}`,
    '',
    'Recinto\tSuperficie (m²)\tPerímetro (m)',
    ...cuadro.rooms.map((room) => `${roomTitle(room)}\t${cell(room.areaM2)}\t${formatMetres(room.perimeterM)}`),
    `Total\t${cell(cuadro.totalAreaM2)}\t${formatMetres(cuadro.totalPerimeterM)}`,
    ...(cuadro.slabs.length > 0 ? [`Superficie de losa\t${cell(cuadro.slabAreaM2)}\t${formatMetres(cuadro.slabPerimeterM)}`] : []),
    '',
    'Tipo\tPartida\tCantidad\tTamaño',
    ...[...cuadro.doors, ...cuadro.windows].map((row) => `${OPENING_LABEL[row.kind]}\t${row.name}\t${row.count}\t${row.size ?? ''}`),
    `Puertas\tTotal\t${cuadro.doorCount}`,
    `Ventanas\tTotal\t${cuadro.windowCount}`,
    '',
    `Total construido (m²)\t${cell(cuadro.builtM2)}`,
  ];
  return lines.join('\n');
}

export function cuadroFileName(projectName: string | undefined, sheetName: string | undefined): string {
  return `${slug(projectName ?? '', 'proyecto')}-${slug(sheetName ?? '', 'hoja')}-cuadro.csv`;
}
