import { UOM_LABEL } from '../domain/quantityMatrix';
import { slug } from '../export/filenames';
import { CSV_BOM, CSV_SEPARATOR, csvField } from '../itemizado/csv';
import { CURRENCY_DECIMALS, CURRENCY_LABEL, type Currency } from '../itemizado/money';
import type { DiffRow, DiffSummary } from './diff';
import { STATUS_LABEL } from './format';

const EOL = '\r\n';

/** A number with the decimal comma of es-CL and no thousands separator, so Excel reads it as a number. */
function csvNumber(value: number | null, decimals: number): string {
  return value === null ? '' : value.toFixed(decimals).replace('.', ',');
}

/** Quantities keep up to 2 decimals, but a whole one is written whole. */
function csvQuantity(value: number | null): string {
  return csvNumber(value, value !== null && Number.isInteger(value) ? 0 : 2);
}

export type ChangesCsvInput = {
  rows: readonly DiffRow[];
  summary: DiffSummary;
  currency: Currency;
  beforeName: string;
  afterName: string;
};

/**
 * The report of changes as the table shows it, every row (also the ones without change). Text goes through `csvField`;
 * numbers are written as they are: a negative difference must stay a number, not become text with a quote mark.
 */
export function buildChangesCsv({ rows, summary, currency, beforeName, afterName }: ChangesCsvInput): string {
  const unit = CURRENCY_LABEL[currency];
  const decimals = CURRENCY_DECIMALS[currency];
  const lines: string[][] = [
    ['Antes', csvField(beforeName)],
    ['Después', csvField(afterName)],
    [],
    ['Partida', 'Medida', 'Unidad', 'Antes', 'Después', 'Diferencia', 'Variación (%)', `Precio unitario (${unit})`, `Efecto en costo (${unit})`, 'Estado'].map(csvField),
  ];

  for (const row of rows) {
    lines.push([
      csvField(row.name),
      csvField(row.quantityName),
      csvField(UOM_LABEL[row.uom] ?? row.uom),
      csvQuantity(row.before),
      csvQuantity(row.after),
      csvQuantity(row.diff),
      csvNumber(row.percent, 1),
      row.price === undefined ? '' : String(row.price).replace('.', ','),
      csvNumber(row.effect, decimals),
      csvField(STATUS_LABEL[row.status]),
    ]);
  }
  lines.push(['Efecto en costo directo', '', '', '', '', '', '', '', csvNumber(summary.effect, decimals), ''].map((cell, i) => (i === 0 ? csvField(cell) : cell)));

  return CSV_BOM + lines.map((line) => line.join(CSV_SEPARATOR)).join(EOL) + EOL;
}

export function changesFileName(projectName: string | undefined): string {
  return `${slug(projectName ?? '', 'proyecto')}-cambios.csv`;
}
