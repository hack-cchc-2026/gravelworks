import { slug } from '../export/filenames';
import { CSV_BOM, CSV_SEPARATOR, csvField } from '../itemizado/csv';
import { CURRENCY_DECIMALS, CURRENCY_LABEL, type Currency } from '../itemizado/money';
import { CURVE_LABEL, monthLabel, type FlujoParams, type FlujoPlan } from './model';

const EOL = '\r\n';

/** A number with the decimal comma of es-CL and no thousands separator, so Excel reads it as a number. */
function csvNumber(value: number, decimals: number): string {
  const fixed = value.toFixed(decimals);
  return (Number(fixed) === 0 ? fixed.replace('-', '') : fixed).replace('.', ',');
}

/** A number stays a number (a negative one is not guarded as a formula); any other text is quoted when it needs it. */
const field = (cell: string): string => (/^-?\d+(,\d+)?$/.test(cell) ? cell : csvField(cell));

export type FlujoCsvInput = {
  plan: FlujoPlan;
  params: FlujoParams;
  currency: Currency;
  iva: number;
  ivaPercent: number;
  /** The contract is only a part of the budget: some rows have no price yet. */
  partial: boolean;
};

/** The cash flow as the table shows it: one row per month, the totals, and the contract with its IVA below. */
export function buildFlujoCsv({ plan, params, currency, iva, ivaPercent, partial }: FlujoCsvInput): string {
  const unit = CURRENCY_LABEL[currency];
  const decimals = CURRENCY_DECIMALS[currency];
  const money = (value: number) => csvNumber(value, decimals);
  const percent = (value: number) => csvNumber(value, 1);
  const rows: string[][] = [
    ['Mes', 'Avance del mes (%)', 'Avance acumulado (%)', `Estado de pago (${unit})`, `Devolución de anticipo (${unit})`, `Retención (${unit})`, `Neto a recibir (${unit})`, `Acumulado (${unit})`],
  ];
  for (const row of plan.rows) {
    const isEstado = row.kind === 'estado';
    rows.push([
      monthLabel(row),
      isEstado ? percent(row.progress) : '',
      isEstado ? percent(row.cumulativeProgress) : '',
      isEstado ? money(row.gross) : '',
      isEstado ? money(row.advanceReturn) : '',
      // What is withheld goes negative and what is paid back goes positive, so the column adds up with the net.
      row.retention > 0 || row.retentionReturned > 0 ? money(row.retentionReturned - row.retention) : '',
      money(row.net),
      money(row.cumulative),
    ]);
  }
  rows.push([
    'Total',
    '',
    '',
    money(plan.totals.gross),
    money(plan.totals.advanceReturn),
    money(plan.totals.retentionReturned - plan.totals.retention),
    money(plan.totals.net),
    '',
  ]);
  rows.push([]);
  rows.push([partial ? 'Contrato parcial, sin IVA' : 'Contrato sin IVA', money(plan.contract)]);
  rows.push([`IVA ${ivaPercent} %`, money(iva)]);
  rows.push([partial ? 'Total parcial con IVA' : 'Total con IVA', money(plan.contract + iva)]);
  rows.push([]);
  rows.push(['Plazo (meses)', String(params.months)]);
  rows.push(['Anticipo (%)', csvNumber(params.advancePercent, 2)]);
  rows.push(['Retención por estado de pago (%)', csvNumber(params.retentionPercent, 2)]);
  rows.push(['Tope de retención (% del contrato)', csvNumber(params.retentionCapPercent, 2)]);
  rows.push(['Curva de avance', CURVE_LABEL[params.curve]]);
  return CSV_BOM + rows.map((row) => row.map(field).join(CSV_SEPARATOR)).join(EOL) + EOL;
}

export function flujoFileName(projectName: string | undefined): string {
  return `${slug(projectName ?? '', 'proyecto')}-flujo-de-caja.csv`;
}
