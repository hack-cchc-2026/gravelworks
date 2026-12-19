import { parseQuantity } from './parse';

/** What the person tells the app about the columns of the pasted table. `null` is "this table has no such column". */
export type ColumnMap = {
  item: number | null;
  description: number | null;
  unit: number | null;
  quantity: number | null;
};

export const COLUMN_FIELDS = ['item', 'description', 'unit', 'quantity'] as const;
export type ColumnField = (typeof COLUMN_FIELDS)[number];

/** Names of the fields, as the preview and the CSV show them. */
export const COLUMN_LABEL: Record<ColumnField, string> = {
  item: 'Ítem',
  description: 'Descripción',
  unit: 'Unidad',
  quantity: 'Cantidad referencial',
};

/** One line of the mandante's itemizado, as it was read. */
export type TenderRow = {
  /** Position in the table, stable for as long as the itemizado is loaded. Links and prices hang from it. */
  id: string;
  /** Every original cell, in the original order. */
  cells: string[];
  /** A chapter title: a row with no unit. It has no quantity, link or price. */
  title: boolean;
  item: string;
  description: string;
  unit: string;
  /** Quantity the mandante wrote, or `null` when there is none (or it is not a number). */
  reference: number | null;
};

const HEADER_PATTERNS: Record<ColumnField, RegExp> = {
  item: /^(item|ítem|nº|n°|no\.?|n\.?º|num|número|numero|código|codigo|cod\.?|partida n)/i,
  description: /(descrip|designaci|glosa|detalle|nombre|partida|actividad)/i,
  unit: /^(unidad|unid|und|ud\.?|u\.?m\.?|un\.?|u)$/i,
  quantity: /(cant|metrado|volumen)/i,
};

/** The units of an itemizado of building works, written the ways people write them. */
const UNIT_ALIASES: Record<string, string> = {
  m2: 'm2',
  mt2: 'm2',
  mts2: 'm2',
  m3: 'm3',
  mt3: 'm3',
  mts3: 'm3',
  m: 'm',
  ml: 'm',
  mt: 'm',
  mts: 'm',
  lm: 'm',
  un: 'un',
  u: 'un',
  ud: 'un',
  und: 'un',
  unid: 'un',
  unidad: 'un',
  unidades: 'un',
  cu: 'un',
  ea: 'un',
  gl: 'gl',
  glb: 'gl',
  global: 'gl',
  kg: 'kg',
  kgs: 'kg',
  ton: 'ton',
  t: 'ton',
  ft: 'ft',
  lf: 'ft',
  ft2: 'ft2',
  sf: 'ft2',
  yd2: 'yd2',
  sy: 'yd2',
  yd3: 'yd3',
  cy: 'yd3',
  in: 'in',
  in2: 'in2',
  hr: 'hr',
  hrs: 'hr',
  mes: 'mes',
  pto: 'pto',
  pt: 'pto',
};

/** A unit written any way, as one short form, so "M2", "m²" and "mts2" compare equal. Unknown units stay as typed. */
export function canonicalUnit(text: string): string {
  const clean = text
    .trim()
    .toLowerCase()
    .replace(/²/g, '2')
    .replace(/³/g, '3')
    .replace(/[\s.]/g, '')
    .replace(/^c\/u$/, 'cu');
  return UNIT_ALIASES[clean] ?? clean;
}

const KNOWN_UNITS = new Set(Object.values(UNIT_ALIASES));
const isKnownUnit = (text: string) => text.trim() !== '' && KNOWN_UNITS.has(canonicalUnit(text));

const ITEM_NUMBER = /^\d+([.-]\d+)*\.?$/;

const ratio = (cells: string[], test: (cell: string) => boolean) => {
  const filled = cells.filter((cell) => cell.trim() !== '');
  return filled.length === 0 ? 0 : filled.filter(test).length / filled.length;
};

/** True when the first row names the columns instead of holding an item: it has text but no quantity or item number. */
export function looksLikeHeader(rows: string[][]): boolean {
  const first = rows[0];
  if (!first || rows.length < 2) return false;
  const named = first.some((cell) => COLUMN_FIELDS.some((field) => HEADER_PATTERNS[field].test(cell.trim())));
  const holdsData = first.some((cell) => /\d/.test(cell) && parseQuantity(cell) !== null);
  return named && !holdsData;
}

/** A first guess of which column is which, from the header when there is one and from what the cells hold otherwise. */
export function guessColumns(rows: string[][], hasHeader: boolean): ColumnMap {
  const width = rows[0]?.length ?? 0;
  const body = hasHeader ? rows.slice(1) : rows;
  const header = hasHeader ? (rows[0] ?? []) : [];
  const column = (index: number) => body.map((row) => row[index] ?? '');
  const map: ColumnMap = { item: null, description: null, unit: null, quantity: null };
  const taken = new Set<number>();
  const take = (field: ColumnField, index: number | undefined) => {
    if (index === undefined || index < 0 || taken.has(index)) return;
    map[field] = index;
    taken.add(index);
  };
  const columns = Array.from({ length: width }, (_, index) => index);

  // The unit is the most recognisable column, so it goes first and the description cannot swallow it ("Unidad").
  take('unit', columns.find((index) => HEADER_PATTERNS.unit.test((header[index] ?? '').trim())));
  take('quantity', columns.find((index) => !taken.has(index) && HEADER_PATTERNS.quantity.test(header[index] ?? '')));
  take('item', columns.find((index) => !taken.has(index) && HEADER_PATTERNS.item.test((header[index] ?? '').trim())));
  take('description', columns.find((index) => !taken.has(index) && HEADER_PATTERNS.description.test(header[index] ?? '')));

  if (map.unit === null) {
    const best = columns
      .filter((index) => !taken.has(index))
      .map((index) => ({ index, score: ratio(column(index), isKnownUnit) }))
      .filter(({ score }) => score >= 0.4)
      .sort((a, b) => b.score - a.score)[0];
    take('unit', best?.index);
  }
  if (map.item === null) {
    take(
      'item',
      columns.find((index) => !taken.has(index) && ratio(column(index), (cell) => ITEM_NUMBER.test(cell.trim())) >= 0.5 && index < (map.unit ?? width)),
    );
  }
  if (map.quantity === null && map.unit !== null) {
    take(
      'quantity',
      columns.find((index) => index > (map.unit ?? 0) && !taken.has(index) && ratio(column(index), (cell) => parseQuantity(cell) !== null) >= 0.4),
    );
  }
  if (map.description === null) {
    const length = (index: number) => column(index).reduce((sum, cell) => sum + cell.length, 0);
    const longest = columns.filter((index) => !taken.has(index)).sort((a, b) => length(b) - length(a))[0];
    take('description', longest);
  }
  return map;
}

/** Names of the original columns: the header row, or the field names it was mapped to and "Columna N" for the rest. */
export function columnNames(rows: string[][], hasHeader: boolean, map: ColumnMap): string[] {
  const width = rows[0]?.length ?? 0;
  return Array.from({ length: width }, (_, index) => {
    const named = hasHeader ? (rows[0]?.[index] ?? '').trim() : '';
    if (named !== '') return named;
    const field = COLUMN_FIELDS.find((candidate) => map[candidate] === index);
    return field ? COLUMN_LABEL[field] : `Columna ${index + 1}`;
  });
}

/**
 * The rows of the itemizado. Empty lines are dropped; a row with no unit is a chapter title and keeps its text.
 * Without a unit column nothing can be told apart, so every row is a line to price.
 */
export function buildTenderRows(rows: string[][], hasHeader: boolean, map: ColumnMap): TenderRow[] {
  const body = hasHeader ? rows.slice(1) : rows;
  const at = (row: string[], index: number | null) => (index === null ? '' : (row[index] ?? '').trim());
  const result: TenderRow[] = [];
  for (const cells of body) {
    const item = at(cells, map.item);
    const description = at(cells, map.description);
    const unit = at(cells, map.unit);
    if (item === '' && description === '' && unit === '') continue;
    const reference = map.quantity === null ? null : parseQuantity(at(cells, map.quantity));
    result.push({
      id: `r${result.length + 1}`,
      cells,
      title: map.unit !== null && unit === '',
      item,
      description,
      unit,
      reference,
    });
  }
  return result;
}
