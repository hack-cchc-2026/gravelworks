import { UOM_LABEL } from '../domain/quantityMatrix';
import { slug } from '../export/filenames';
import { csvField } from '../itemizado/csv';
import { CURRENCY_DECIMALS, CURRENCY_LABEL, type Currency } from '../itemizado/money';
import type { Prices } from '../itemizado/prices';
import { pendingNotice, subtotalOf, summarize, type ItemRow } from '../itemizado/rows';
import type { NotasImprimibles } from '../notas/print';
import { roundQuantity } from '../lib/quantities';
import { APU_TYPE_LABEL, apuTotal, lineSubtotal, type ApuMap } from './apu';
import { formatPercent, incidence, IVA_PERCENT, missingRows, missingText, summarizeOffer, totalLabel, type Percentages } from './summary';

/** Excel in Spanish reads `;` as the separator and needs the BOM to read UTF-8. */
const SEPARATOR = ';';
const BOM = '\uFEFF';
const EOL = '\r\n';

/** A number with the decimal comma of es-CL and no thousands separator, so Excel reads it as a number. */
function csvNumber(value: number, decimals: number): string {
  return value.toFixed(decimals).replace('.', ',');
}

/** The number as it is, up to the digits it has (rendimientos and prices of inputs). */
function csvPlain(value: number): string {
  return String(Number(value.toFixed(6))).replace('.', ',');
}

function csvQuantity(row: ItemRow): string {
  if (row.value === null) return '';
  const rounded = roundQuantity(row.value, row.uom);
  return csvNumber(rounded, Number.isInteger(rounded) ? 0 : 2);
}

function toText(lines: string[][]): string {
  return BOM + lines.map((line) => line.map(csvField).join(SEPARATOR)).join(EOL) + EOL;
}

/** The name of the row as the screen shows it: the quantity is added when its condition has several. */
export function rowTitle(row: ItemRow, rows: readonly ItemRow[]): string {
  const several = rows.filter((other) => other.conditionId === row.conditionId).length > 1;
  return several ? `${row.name} · ${row.quantityName}` : row.name;
}

const unitOf = (row: ItemRow) => UOM_LABEL[row.uom] ?? row.uom;

export type PresupuestoCsvInput = {
  rows: readonly ItemRow[];
  prices: Prices;
  currency: Currency;
  percentages: Percentages;
  /** Percentage of gastos generales taken from the detail of the Gastos tab, or nothing to use `percentages.gg`. */
  ggPercent?: number | null;
  /** The notes of the budget, from `notasParaImprimir`. They go after the summary; without them the file is the same as before. */
  notas?: NotasImprimibles | null;
};

/** The presupuesto as the table shows it, with the summary of the offer at the foot and, if there are, its notes. */
export function buildPresupuestoCsv({ rows, prices, currency, percentages, ggPercent = null, notas = null }: PresupuestoCsvInput): string {
  const unit = CURRENCY_LABEL[currency];
  const decimals = CURRENCY_DECIMALS[currency];
  const { directCost: rawDirectCost, pendingRows, unpricedRows } = summarize(rows, prices);
  const offer = summarizeOffer(rawDirectCost, percentages, currency, ggPercent);
  const lines: string[][] = [['Ítem', 'Partida', 'Unidad', 'Cantidad', `Precio unitario (${unit})`, `Subtotal (${unit})`, 'Incidencia (%)']];

  rows.forEach((row, index) => {
    const price = prices[row.key];
    const subtotal = subtotalOf(row, prices);
    const share = incidence(subtotal, rawDirectCost);
    lines.push([
      String(index + 1),
      rowTitle(row, rows),
      unitOf(row),
      csvQuantity(row),
      price === undefined ? '' : csvPlain(price),
      subtotal === null ? '' : csvNumber(subtotal, decimals),
      share === null ? '' : csvNumber(share, 1),
    ]);
  });

  const foot = (label: string, amount: number) => lines.push(['', label, '', '', '', csvNumber(amount, decimals), '']);
  foot('Costo directo', offer.directCost);
  foot(ggPercent === null ? `Gastos generales (${csvPlain(percentages.gg)} %)` : `Gastos generales (GG detallado: ${formatPercent(ggPercent)})`, offer.gg);
  foot(`Utilidades (${csvPlain(percentages.utilidades)} %)`, offer.utilidades);
  foot(`Imprevistos (${csvPlain(percentages.imprevistos)} %)`, offer.imprevistos);
  foot('Neto', offer.neto);
  foot(`IVA (${IVA_PERCENT} %)`, offer.iva);
  const missing = missingRows({ pendingRows, unpricedRows });
  foot(totalLabel(missing), offer.total);

  if (missing > 0) lines.push([`${missingText(missing)} Un precio que falta no se cuenta como cero.`]);
  if (pendingRows > 0) lines.push([pendingNotice(pendingRows)]);
  if (unpricedRows > 0) lines.push([`${unpricedRows} ${unpricedRows === 1 ? 'fila no tiene precio' : 'filas no tienen precio'} y tampoco suma.`]);
  if (notas && notas.length > 0) {
    lines.push([]);
    lines.push(['Notas al presupuesto']);
    for (const section of notas) {
      lines.push([section.heading]);
      for (const nota of section.items) lines.push([nota.code, nota.title, nota.reference ? `${nota.text} (Ver: ${nota.reference})` : nota.text]);
    }
  }
  return toText(lines);
}

export type ApuCsvInput = {
  rows: readonly ItemRow[];
  apus: ApuMap;
  currency: Currency;
};

/** Every line of every APU, with the total of each one after its lines. */
export function buildApuCsv({ rows, apus, currency }: ApuCsvInput): string {
  const unit = CURRENCY_LABEL[currency];
  const decimals = CURRENCY_DECIMALS[currency];
  const lines: string[][] = [
    ['Ítem', 'Partida', 'Unidad de la partida', 'Tipo', 'Descripción', 'Unidad', 'Rendimiento', `Precio unitario (${unit})`, `Subtotal (${unit})`],
  ];

  rows.forEach((row, index) => {
    const apu = apus[row.key];
    if (!apu) return;
    const head = [String(index + 1), rowTitle(row, rows), unitOf(row)];
    for (const line of apu.lines) {
      lines.push([
        ...head,
        APU_TYPE_LABEL[line.type],
        line.description,
        line.unit,
        csvPlain(line.yield),
        csvPlain(line.price),
        csvNumber(lineSubtotal(line, currency), decimals),
      ]);
    }
    lines.push([...head, 'Total APU', '', '', '', '', csvNumber(apuTotal(apu, currency), decimals)]);
  });

  return toText(lines);
}

export const presupuestoFileName = (projectName: string | undefined) => `${slug(projectName ?? '', 'proyecto')}-presupuesto.csv`;
export const apuFileName = (projectName: string | undefined) => `${slug(projectName ?? '', 'proyecto')}-apu.csv`;
