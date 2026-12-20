import { categoryOf, type PackageArchive } from '../api/expediente';
import type { Currency, PriceDefinition, PriceOut } from '../api/propuesta';

/** One unit price read from the CSV, before it gets its reference and source. */
export type PriceRow = { line: number; code: string; description: string; unit: string; amount: string; currency: Currency };
/** A line of the CSV that cannot become a price, and why (shown to the person: written here, never by the server). */
export type RowError = { line: number; reason: string };
export type ParsedCsv = { rows: PriceRow[]; errors: RowError[]; missingColumns: string[] };

/** The columns, by the names a person would write in a header (lower case, without accents). */
const COLUMNS = {
  code: ['codigo', 'item', 'cod', 'partida_codigo'],
  description: ['descripcion', 'partida', 'nombre', 'nombre_partida'],
  unit: ['unidad', 'ud', 'un'],
  amount: ['pu', 'p_u', 'precio_unitario', 'precio', 'valor'],
  currency: ['moneda'],
} as const;
const REQUIRED = ['code', 'description', 'unit', 'amount'] as const;
const LABEL: Record<(typeof REQUIRED)[number], string> = { code: 'codigo', description: 'descripcion', unit: 'unidad', amount: 'pu' };

const fold = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '');

/** Splits CSV text in cells: quotes, doubled quotes and line breaks inside quotes, with `;` or `,` as separator. */
export function splitCsv(text: string, separator: string): string[][] {
  const out: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === separator) {
      row.push(cell);
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i += 1;
      row.push(cell);
      out.push(row);
      row = [];
      cell = '';
    } else cell += ch;
  }
  if (cell !== '' || row.length > 0) {
    row.push(cell);
    out.push(row);
  }
  return out;
}

/** The separator of the header line: `;` (Excel in Spanish) when it has more `;` than `,`. */
const separatorOf = (text: string) => {
  const head = text.split(/\r?\n/, 1)[0] ?? '';
  return (head.match(/;/g)?.length ?? 0) > (head.match(/,/g)?.length ?? 0) ? ';' : ',';
};

/**
 * A positive amount written as a person writes it: «0,043», «1.234,56», «1234.56» or «$ 1.500». The last `.` or `,`
 * is the decimal mark when both appear; a lone `,` is decimal. Returns a plain decimal string, or `null`.
 */
export function parseAmount(raw: string): string | null {
  let text = raw.replace(/[\s$]|UF/gi, '');
  if (!text) return null;
  const comma = text.lastIndexOf(',');
  const dot = text.lastIndexOf('.');
  if (comma >= 0 && dot >= 0) text = comma > dot ? text.replace(/\./g, '').replace(',', '.') : text.replace(/,/g, '');
  else if (comma >= 0) text = text.replace(',', '.');
  if (!/^\d+(\.\d+)?$/.test(text)) return null;
  const n = Number(text);
  return Number.isFinite(n) && n > 0 ? text : null;
}

/** Reads the CSV of unit prices: one price per row with code, description, unit, PU and, optionally, currency. */
export function parsePriceCsv(text: string): ParsedCsv {
  const clean = text.replace(/^\uFEFF/, '');
  const [header = [], ...lines] = splitCsv(clean, separatorOf(clean));
  const names = header.map(fold);
  const index = Object.fromEntries(
    Object.entries(COLUMNS).map(([key, aliases]) => [key, names.findIndex((name) => (aliases as readonly string[]).includes(name))]),
  ) as Record<keyof typeof COLUMNS, number>;
  const missingColumns = REQUIRED.filter((key) => index[key] < 0).map((key) => LABEL[key]);
  if (missingColumns.length > 0) return { rows: [], errors: [], missingColumns };

  const rows: PriceRow[] = [];
  const errors: RowError[] = [];
  const seen = new Map<string, number>();
  lines.forEach((cells, i) => {
    const line = i + 2; // the header is line 1
    const get = (key: keyof typeof COLUMNS) => (index[key] >= 0 ? (cells[index[key]] ?? '').trim() : '');
    if (cells.every((cell) => cell.trim() === '')) return;
    const code = get('code');
    const description = get('description');
    const unit = get('unit');
    const amount = parseAmount(get('amount'));
    const currencyText = get('currency').toUpperCase() || 'UF';
    if (!code) return errors.push({ line, reason: 'Falta el código.' });
    if (!description) return errors.push({ line, reason: 'Falta la descripción.' });
    if (!unit) return errors.push({ line, reason: 'Falta la unidad.' });
    if (amount === null) return errors.push({ line, reason: 'El PU no es un número mayor que cero.' });
    if (currencyText !== 'UF' && currencyText !== 'CLP') return errors.push({ line, reason: 'La moneda debe ser UF o CLP.' });
    const first = seen.get(code);
    if (first !== undefined) return errors.push({ line, reason: `El código ${code} ya está en la línea ${first}.` });
    seen.set(code, line);
    rows.push({ line, code, description, unit, amount, currency: currencyText });
  });
  return { rows, errors, missingColumns };
}

/** Separator of the reference: `<itemizado>|<código>`, the key the backend prices each partida by. */
export const REFERENCE_SEP = '|';

/** The records to import: each price tied to the itemizado of the tender and to its line of the CSV. */
export function toDefinitions(rows: PriceRow[], itemizado: string, fileName: string): PriceDefinition[] {
  return rows.map((row) => ({
    reference: `${itemizado}${REFERENCE_SEP}${row.code}`,
    description: row.description,
    unit: row.unit,
    currency: row.currency,
    amount: row.amount,
    source: { document: fileName, locator: `línea ${row.line}`, detail: 'Precio unitario cargado desde un CSV en la app.' },
  }));
}

/**
 * The name the backend keys this tender's prices by: the file name, without extension, of the one confirmed
 * itemizado (.xlsx) of the project's packages. `null` when there is none, or more than one.
 */
export function itemizadoOf(archives: PackageArchive[]): string | null {
  const names = new Set(
    archives
      .flatMap((archive) => archive.documents)
      .filter((doc) => categoryOf(doc) === 'itemizado' && doc.decision === 'confirmado' && doc.path.toLowerCase().endsWith('.xlsx'))
      .map((doc) => (doc.path.split('/').pop() ?? doc.path).replace(/\.xlsx$/i, '')),
  );
  return names.size === 1 ? [...names][0] : null;
}

/** A price as the screen lists it: from the CSV being read, or already in the catalog. */
export type ListedPrice = { key: string; code: string; description: string; unit: string; amount: string; currency: Currency; source?: string };

const byCode = (a: ListedPrice, b: ListedPrice) => a.code.localeCompare(b.code, 'es', { numeric: true });

/**
 * The prices of this tender already in the catalog: the latest version of each `<itemizado>|<código>`, by code
 * («1.2» before «1.10»). The backend lists every version, the latest first within a reference.
 */
export function savedPrices(prices: PriceOut[], itemizado: string): ListedPrice[] {
  const prefix = `${itemizado}${REFERENCE_SEP}`;
  const latest = new Map<string, PriceOut>();
  for (const price of prices) {
    if (!price.reference.startsWith(prefix)) continue;
    const seen = latest.get(price.reference);
    if (!seen || price.version > seen.version) latest.set(price.reference, price);
  }
  return [...latest.values()]
    .map((p) => ({ key: p.id, code: p.reference.slice(prefix.length), description: p.description, unit: p.unit, amount: p.amount, currency: p.currency, source: p.source.document }))
    .sort(byCode);
}
