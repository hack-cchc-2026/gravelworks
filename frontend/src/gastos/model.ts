import type { Currency } from '../itemizado/money';
import { roundMoney } from '../presupuesto/apu';

/** How a row is charged: per month, as one lump sum, or as a percentage of the direct cost. */
export type GastoUnit = 'mes' | 'gl' | '%';

export const GASTO_UNITS: readonly GastoUnit[] = ['mes', 'gl', '%'];


export type GastoGroup = 'personal' | 'faenas' | 'garantias' | 'ensayos' | 'oficina';

/** The groups in the order they are shown. */
export const GASTO_GROUPS: readonly { id: GastoGroup; label: string; hint: string }[] = [
  { id: 'personal', label: 'Personal', hint: 'Sueldo mensual de quien está en la obra todo el plazo.' },
  { id: 'faenas', label: 'Instalación de faenas', hint: 'Oficina, bodega, baños, cierre y consumos de la obra.' },
  { id: 'garantias', label: 'Garantías y seguros', hint: 'Lo que cuesta emitir las boletas y contratar el seguro, como % del costo directo.' },
  { id: 'ensayos', label: 'Ensayos y laboratorio', hint: 'Ensayos de hormigón, suelos y otros que exigen las bases.' },
  { id: 'oficina', label: 'Gastos de oficina central', hint: 'La parte de la empresa que se carga a esta obra.' },
];

export function isGastoGroup(value: unknown): value is GastoGroup {
  return GASTO_GROUPS.some((group) => group.id === value);
}

export function isGastoUnit(value: unknown): value is GastoUnit {
  return value === 'mes' || value === 'gl' || value === '%';
}

export type GastoRow = {
  id: string;
  group: GastoGroup;
  name: string;
  /** How many: people, units. */
  quantity: number;
  unit: GastoUnit;
  /** Months it lasts. Only rows charged per month use it. */
  months: number;
  /** Price of one: per month, lump sum, or the percentage. `null` is «no price yet», never zero. */
  price: number | null;
  /** Value loaded from the template that nobody has touched. */
  example: boolean;
};

export type GastosState = {
  rows: readonly GastoRow[];
  /** The percentage of gastos generales of the offer comes from this detail instead of the flat one. */
  useDetail: boolean;
};

export const EMPTY_GASTOS: GastosState = { rows: [], useDetail: false };

/**
 * What one row costs, rounded to what the currency shows, or `null` when it has no price (or, being a percentage,
 * when there is no direct cost to take it from):
 * - per month: quantity × months × price;
 * - global: quantity × price;
 * - percentage: quantity × price % of the direct cost (never of the contract: that would be circular).
 */
export function rowAmount(row: GastoRow, directCost: number, currency: Currency): number | null {
  if (row.price === null) return null;
  switch (row.unit) {
    case 'mes':
      return roundMoney(row.quantity * row.months * row.price, currency);
    case 'gl':
      return roundMoney(row.quantity * row.price, currency);
    case '%':
      return directCost > 0 ? roundMoney((row.quantity * row.price * directCost) / 100, currency) : null;
  }
}

export type GastosTotals = {
  /** Sum of the rows that have an amount. A row without price is left out, not counted as zero. */
  total: number;
  /** Rows with a price, out of all of them. */
  priced: number;
  count: number;
  /** Some row has no price: the total is partial. */
  partial: boolean;
  /** Share of the direct cost, 0 to 100. `null` when there is no direct cost or no priced row. */
  percent: number | null;
  /** Subtotal of each group, only those with rows. */
  byGroup: { group: GastoGroup; total: number; priced: number; count: number }[];
};

export function computeGastos(rows: readonly GastoRow[], directCost: number, currency: Currency): GastosTotals {
  // The same base the offer uses: the direct cost rounded to what the currency shows.
  const base = directCost > 0 ? roundMoney(directCost, currency) : 0;
  let total = 0;
  let priced = 0;
  const groups = new Map<GastoGroup, { total: number; priced: number; count: number }>();
  for (const row of rows) {
    const entry = groups.get(row.group) ?? { total: 0, priced: 0, count: 0 };
    entry.count += 1;
    if (row.price !== null) {
      priced += 1;
      entry.priced += 1;
    }
    const amount = rowAmount(row, base, currency);
    if (amount !== null) {
      total += amount;
      entry.total += amount;
    }
    groups.set(row.group, entry);
  }
  total = roundMoney(total, currency);
  return {
    total,
    priced,
    count: rows.length,
    partial: priced < rows.length,
    percent: base > 0 && priced > 0 ? (total / base) * 100 : null,
    byGroup: GASTO_GROUPS.flatMap(({ id }) => {
      const entry = groups.get(id);
      return entry ? [{ group: id, ...entry, total: roundMoney(entry.total, currency) }] : [];
    }),
  };
}

/**
 * The percentage of gastos generales that the offer takes from the detail, or `null` to use the flat one. It is the
 * exact share (not rounded to what the screen shows), so the amount of gastos generales is the total of the detail.
 */
export function detailedGgPercent(state: GastosState, directCost: number, currency: Currency): number | null {
  if (!state.useDetail) return null;
  return computeGastos(state.rows, directCost, currency).percent;
}

/** «Falta el precio de 2 filas» / the avance of the detail. */
export type GastosProgress = { priced: number; count: number; partial: boolean; examples: number };

export function gastosProgress(rows: readonly GastoRow[]): GastosProgress {
  const priced = rows.filter((row) => row.price !== null).length;
  return { priced, count: rows.length, partial: priced < rows.length, examples: rows.filter((row) => row.example).length };
}

export const MAX_MONTHS = 120;
