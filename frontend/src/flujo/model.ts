import { CURRENCY_DECIMALS, type Currency } from '../itemizado/money';

/** How the work advances: an S curve (slow start, fast middle, slow end) or the same each month. */
export type Curve = 'scurve' | 'linear';

export const CURVES: readonly Curve[] = ['scurve', 'linear'];

export const CURVE_LABEL: Record<Curve, string> = { scurve: 'Curva S', linear: 'Lineal' };

export function isCurve(value: unknown): value is Curve {
  return value === 'scurve' || value === 'linear';
}

/** What a person sets about the contract. Percentages are as typed (5 means 5 %). */
export type FlujoParams = {
  /** Months of the work, a whole number of 1 or more. */
  months: number;
  /** Advance paid by the mandante at the start, as a percentage of the contract. */
  advancePercent: number;
  /** Withheld from each estado de pago, as a percentage of its gross amount. */
  retentionPercent: number;
  /** The retention never goes over this percentage of the contract. */
  retentionCapPercent: number;
  /** Months after the end of the work in which the retention is paid back (the provisional reception). `null` is the default. */
  returnAfter: number | null;
  curve: Curve;
  /** Amount typed by hand when the budget has no total yet. `null` when none. */
  manualAmount: number | null;
  /** Use `manualAmount` even though the budget has a total. Without a total the typed amount is always the one used. */
  useManual: boolean;
};

export const MAX_MONTHS = 120;
export const MAX_RETURN_AFTER = 36;
export const DEFAULT_RETURN_AFTER = 1;

export const DEFAULT_PARAMS: FlujoParams = {
  months: 12,
  advancePercent: 10,
  retentionPercent: 5,
  retentionCapPercent: 5,
  returnAfter: null,
  curve: 'scurve',
  manualAmount: null,
  useManual: false,
};

/** The month in which the retention comes back. */
export function returnMonthOf(params: Pick<FlujoParams, 'months' | 'returnAfter'>): number {
  return params.months + (params.returnAfter ?? DEFAULT_RETURN_AFTER);
}

/**
 * The accumulated progress of the work, 0 to 1, at the end of month `month` of `months`. It is exactly 1 at the end,
 * so the progress of each month (a difference) adds up to 100 %.
 */
export function cumulativeProgress(month: number, months: number, curve: Curve): number {
  if (month <= 0) return 0;
  if (month >= months) return 1;
  const t = month / months;
  return curve === 'linear' ? t : t * t * (3 - 2 * t);
}

/** `anticipo` is the advance at the start (month 0); `estado` a monthly estado de pago; `devolucion` the month the retention is paid back. */
export type FlujoRowKind = 'anticipo' | 'estado' | 'devolucion';

export type FlujoRow = {
  kind: FlujoRowKind;
  /** 0 is the start of the work. */
  month: number;
  /** Progress of the month, 0 to 100. */
  progress: number;
  /** Accumulated progress, 0 to 100. */
  cumulativeProgress: number;
  /** Estado de pago before discounts. */
  gross: number;
  /** Part of the advance given back in this estado. */
  advanceReturn: number;
  /** Withheld from this estado. */
  retention: number;
  /** Retention paid back in this month. */
  retentionReturned: number;
  /** What the mandante pays this month. */
  net: number;
  /** What has been received up to this month. */
  cumulative: number;
};

export type FlujoTotals = {
  gross: number;
  advanceReturn: number;
  retention: number;
  retentionReturned: number;
  /** Everything received: the advance, the nets of the estados and the retention paid back. */
  net: number;
};

export type FlujoPlan = {
  contract: number;
  advance: number;
  /** What is withheld in all, never over the cap. */
  retained: number;
  /** The month the retention is paid back; `null` when nothing was withheld. */
  returnMonth: number | null;
  rows: FlujoRow[];
  totals: FlujoTotals;
};

/**
 * The cash flow of a contract. It works in whole units of the currency (pesos, or hundredths of UF), so every figure
 * adds up by hand:
 * - the gross of each estado is the rounded accumulated amount minus what was already billed; the last month closes
 *   exactly at the contract, so the rounding of the others never leaves a peso apart;
 * - the advance is given back in proportion to the progress, closing exactly at the advance;
 * - the retention is a percentage of each gross, until the cap; what was really withheld is paid back in one go.
 * The nets of the estados, the advance and the retention paid back add up to the contract.
 */
export function buildFlujo(contract: number, params: FlujoParams, currency: Currency): FlujoPlan {
  const factor = 10 ** CURRENCY_DECIMALS[currency];
  const units = (amount: number) => Math.round(Number((amount * factor).toPrecision(15)));
  const money = (value: number) => value / factor;
  const percentOf = (base: number, percent: number) => Math.round(Number(((base * percent) / 100).toPrecision(15)));

  const months = Math.max(1, Math.floor(params.months));
  const total = Math.max(0, units(contract));
  const advance = percentOf(total, params.advancePercent);
  const cap = percentOf(total, params.retentionCapPercent);
  const returnMonth = returnMonthOf({ months, returnAfter: params.returnAfter });

  type Draft = Omit<FlujoRow, 'net' | 'cumulative'>;
  const drafts: Draft[] = [];
  if (advance > 0) {
    drafts.push({ kind: 'anticipo', month: 0, progress: 0, cumulativeProgress: 0, gross: 0, advanceReturn: 0, retention: 0, retentionReturned: 0 });
  }

  let billed = 0;
  let giveBack = 0;
  let withheld = 0;
  let previous = 0;
  for (let month = 1; month <= months; month += 1) {
    const accumulated = cumulativeProgress(month, months, params.curve);
    const last = month === months;
    const billedTo = last ? total : percentOf(total, accumulated * 100);
    const gross = billedTo - billed;
    const givenBackTo = last ? advance : percentOf(advance, accumulated * 100);
    const advanceReturn = givenBackTo - giveBack;
    const retention = Math.max(0, Math.min(percentOf(gross, params.retentionPercent), cap - withheld));
    drafts.push({
      kind: 'estado',
      month,
      progress: (accumulated - previous) * 100,
      cumulativeProgress: accumulated * 100,
      gross,
      advanceReturn,
      retention,
      retentionReturned: 0,
    });
    billed = billedTo;
    giveBack = givenBackTo;
    withheld += retention;
    previous = accumulated;
  }

  // The retention comes back in its month: inside the last estado when it is paid at the end, in a row of its own after it.
  if (withheld > 0) {
    const inside = drafts.find((draft) => draft.kind === 'estado' && draft.month === returnMonth);
    if (inside) inside.retentionReturned = withheld;
    else {
      drafts.push({ kind: 'devolucion', month: returnMonth, progress: 0, cumulativeProgress: 100, gross: 0, advanceReturn: 0, retention: 0, retentionReturned: withheld });
    }
  }

  let cumulative = 0;
  const rows: FlujoRow[] = drafts.map((draft) => {
    const net = draft.kind === 'anticipo' ? advance : draft.gross - draft.advanceReturn - draft.retention + draft.retentionReturned;
    cumulative += net;
    return {
      ...draft,
      gross: money(draft.gross),
      advanceReturn: money(draft.advanceReturn),
      retention: money(draft.retention),
      retentionReturned: money(draft.retentionReturned),
      net: money(net),
      cumulative: money(cumulative),
    };
  });

  const sum = (pick: (row: FlujoRow) => number) => rows.reduce((acc, row) => acc + Math.round(pick(row) * factor), 0);
  return {
    contract: money(total),
    advance: money(advance),
    retained: money(withheld),
    returnMonth: withheld > 0 ? returnMonth : null,
    rows,
    totals: {
      gross: money(sum((row) => row.gross)),
      advanceReturn: money(sum((row) => row.advanceReturn)),
      retention: money(sum((row) => row.retention)),
      retentionReturned: money(sum((row) => row.retentionReturned)),
      net: money(sum((row) => row.net)),
    },
  };
}

/** The label of a row's month: "Inicio", "Mes 3". */
export function monthLabel(row: Pick<FlujoRow, 'kind' | 'month'>): string {
  return row.kind === 'anticipo' ? 'Inicio' : `Mes ${row.month}`;
}

export type ParsedWhole = { ok: true; value: number } | { ok: false };

/** A whole number between `min` and `max`: "12", " 8 ". Anything else is not valid. */
export function parseWhole(text: string, min: number, max: number): ParsedWhole {
  const clean = text.trim();
  if (!/^\d+$/.test(clean)) return { ok: false };
  const value = Number(clean);
  return value >= min && value <= max ? { ok: true, value } : { ok: false };
}
