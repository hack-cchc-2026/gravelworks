import { slug } from '../../export/filenames';
import { roundQuantity } from '../../lib/quantities';
import { CSV_BOM, CSV_SEPARATOR, csvField } from '../csv';
import { CURRENCY_DECIMALS, CURRENCY_LABEL, type Currency } from '../money';
import type { Line, TenderState } from './compute';
import { parseQuantity } from './parse';

const EOL = '\r\n';

/** Decimal comma of es-CL and no thousands separator, so Excel reads it as a number. The rounding is done before. */
const plain = new Intl.NumberFormat('es-CL', { useGrouping: false, maximumFractionDigits: 6 });

/** Rounded as the screen shows it: `SM` stands for two decimals, `EA` for none. */
const rounded = (value: number, decimals: number) => roundQuantity(value, decimals === 0 ? 'EA' : 'SM');

const numberCell = (value: number | null, decimals: number): string => (value === null ? '' : plain.format(rounded(value, decimals)));

/** A cell of the mandante's table. A number (also a negative one) stays as it came so Excel reads it as a number. */
function originalCell(text: string): string {
  const unsigned = text.trim().replace(/^[-+]/, '');
  const isNumber = /^[-+]\d/.test(text.trim()) && parseQuantity(unsigned) !== null;
  return isNumber ? text.trim() : csvField(text);
}

/**
 * The mandante's itemizado as it came, column by column and in the same order, with the measured quantity, the unit
 * price and the subtotal after it, so it can be pasted back into their spreadsheet. A chapter title keeps its cells
 * and leaves the three new ones empty. A row with no number to give leaves them empty too.
 */
export function buildLicitacionCsv(state: Pick<TenderState, 'headers'>, lines: readonly Line[], currency: Currency): string {
  const unit = CURRENCY_LABEL[currency];
  const decimals = CURRENCY_DECIMALS[currency];
  const width = state.headers.length;
  const records: string[] = [[...state.headers, 'Cantidad medida', `Precio unitario (${unit})`, `Subtotal (${unit})`].map(csvField).join(CSV_SEPARATOR)];
  for (const line of lines) {
    const original = Array.from({ length: width }, (_, index) => originalCell(line.row.cells[index] ?? ''));
    const added = line.row.title
      ? ['', '', '']
      : [
          numberCell(line.quantity, 2),
          line.price === undefined ? '' : plain.format(line.price),
          numberCell(line.subtotal, decimals),
        ];
    records.push([...original, ...added].join(CSV_SEPARATOR));
  }
  return CSV_BOM + records.join(EOL) + EOL;
}

export function licitacionFileName(projectName: string | undefined): string {
  return `${slug(projectName ?? '', 'proyecto')}-licitacion.csv`;
}
