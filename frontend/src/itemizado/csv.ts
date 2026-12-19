import { KIND_LABEL } from '../conditions/catalog';
import { UOM_LABEL } from '../domain/quantityMatrix';
import { slug } from '../export/filenames';
import { quantityDecimals, roundQuantity } from '../lib/quantities';
import { CURRENCY_DECIMALS, CURRENCY_LABEL, type Currency } from './money';
import type { Prices } from './prices';
import { pendingNotice, subtotalOf, summarize, type ItemRow } from './rows';

/** Excel in Spanish reads `;` as the separator and needs the BOM to read UTF-8. */
export const CSV_SEPARATOR = ';';
export const CSV_BOM = '\uFEFF';
const EOL = '\r\n';

/** A number with the decimal comma of es-CL and no thousands separator, so Excel reads it as a number. */
function csvNumber(value: number, decimals: number): string {
  const fixed = value.toFixed(decimals);
  // A small negative rounds to "-0": write plain zero.
  return (Number(fixed) === 0 ? fixed.replace('-', '') : fixed).replace('.', ',');
}

/** The quantity as the table shows it: the decimals of its unit, but a whole one is written whole. */
function csvQuantity(value: number | null, uom: string): string {
  if (value === null) return '';
  const rounded = roundQuantity(value, uom);
  return csvNumber(rounded, Number.isInteger(rounded) ? 0 : quantityDecimals(uom));
}

/** Up to 6 decimals (what a price keeps), never scientific notation, without trailing zeros: "1500", "0,25". */
function csvPrice(value: number): string {
  return csvNumber(value, 6).replace(/,?0+$/, '');
}

/** A cell that is a number: written as it is, never guarded as text, so a negative stays a number. */
type NumberCell = { number: string };
type Cell = string | NumberCell;
const numeric = (text: string): Cell => (text === '' ? '' : { number: text });

/** Quotes a field when it needs it. A text that starts like a formula gets a quote mark so Excel does not run it. */
export function csvField(text: string): string {
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return /[;"\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export type CsvInput = {
  rows: readonly ItemRow[];
  prices: Prices;
  currency: Currency;
};

/** The itemizado as the table shows it: same rows, prices, subtotals, the direct cost and the pending rows marked. */
export function buildCsv({ rows, prices, currency }: CsvInput): string {
  const unit = CURRENCY_LABEL[currency];
  const decimals = CURRENCY_DECIMALS[currency];
  const lines: Cell[][] = [
    ['Partida', 'Medida', 'Tipo', 'Unidad', 'Cantidad', 'Hojas', `Precio unitario (${unit})`, `Subtotal (${unit})`, 'Estado'],
  ];

  for (const row of rows) {
    const price = prices[row.key];
    const subtotal = subtotalOf(row, prices);
    let status = '';
    if (row.pending !== null) status = `Pendiente: ${row.pending}`;
    else if (price === undefined) status = 'Sin precio';
    lines.push([
      row.name,
      row.quantityName,
      KIND_LABEL[row.kind],
      UOM_LABEL[row.uom] ?? row.uom,
      numeric(csvQuantity(row.value, row.uom)),
      row.sheets.map((sheet) => sheet.name).join(', '),
      numeric(price === undefined ? '' : csvPrice(price)),
      numeric(subtotal === null ? '' : csvNumber(subtotal, decimals)),
      status,
    ]);
  }

  const { directCost, pendingRows } = summarize(rows, prices);
  lines.push(['Costo directo', '', '', '', '', '', '', numeric(csvNumber(directCost, decimals)), '']);
  if (pendingRows > 0) lines.push([pendingNotice(pendingRows)]);

  return CSV_BOM + lines.map((line) => line.map((cell) => (typeof cell === 'string' ? csvField(cell) : cell.number)).join(CSV_SEPARATOR)).join(EOL) + EOL;
}

export function itemizadoFileName(projectName: string | undefined): string {
  return `${slug(projectName ?? '', 'proyecto')}-itemizado.csv`;
}

/** Starts the download of a CSV text in the browser. */
export function downloadCsv(text: string, fileName: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  // The browser may still be reading the blob when the click returns.
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
