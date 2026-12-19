/**
 * Cost tracking of the materials and the machinery of a project, as plain data: no React, no storage. For each line it
 * puts the budgeted price next to the price history (every quote received and every price written by hand), and works
 * out the last price, how far it is from the budget and from the price before, and the total with the quantity.
 * A price that does not exist is `null`: never zero, never a guess.
 */
import type { Day } from '../cotizaciones/dates';
import { rentalMode, UNSPECIFIED, type QuoteItem, type QuoteRequest } from '../cotizaciones/model';
import { CURRENCY_DECIMALS, type Currency } from '../itemizado/money';
import type { ApuMap } from '../presupuesto/apu';
import { fold } from './elements';
import type { MaterialListLine } from './materialLines';

/** A deviation over this percentage of the budget is an alert. Exactly this much is not. */
export const ALERT_THRESHOLD_PCT = 5;

export type CostKind = 'materiales' | 'maquinaria';

/** One thing whose cost is followed: a material (with its specification and unit) or a machine (with how it is rented). */
export type CostLine = {
  /** What is saved against it (budget, manual prices). Stable across reloads. */
  key: string;
  kind: CostKind;
  name: string;
  /** What is shown; «Falta especificar» when it was not written. */
  specification: string;
  /** What a quote item must say as its specification to be this line; empty when it was not written. */
  itemSpec: string;
  unit: string;
  /** What a machine's rental mode says ("Por día, con operador"); `null` for materials. */
  mode: string | null;
  /** How much of it the project needs. `null` when it is not measured: its total is then unknown, not zero. */
  quantity: number | null;
  /** The quantity is a structural pre-design, not a measure. Its price is never made up: it comes from a quote or stays «Sin precio». */
  estimated?: boolean;
};

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** What a specified material is saved against: its name, specification and unit, without case or accents. */
export const materialKey = (name: string, specification: string, unit: string): string => `mat|${fold(name)}|${fold(specification)}|${unit}`;

/** What a machine is saved against: equipment, specification, rental mode ("Por día, con operador") and unit. */
export const machineKey = (name: string, specification: string, mode: string, unit: string): string => `maq|${fold(name)}|${fold(specification)}|${fold(mode)}|${unit}`;

/** The line of a material of the Materiales tab. */
export function costLineOfMaterial(line: MaterialListLine): CostLine {
  const itemSpec = line.specified ? line.specification : '';
  const key = line.specified ? materialKey(line.material, itemSpec, line.unit) : `mat|${line.key}`;
  return { key, kind: 'materiales', name: line.material, specification: line.specification, itemSpec, unit: line.unit, mode: null, quantity: line.total, ...(line.estimated ? { estimated: true } : {}) };
}

/** Machines of the machinery requests: one line per equipment, specification and rental mode, with the amount of the last request that asks for it. */
export function costLinesOfMachinery(requests: readonly QuoteRequest[]): CostLine[] {
  const lines = new Map<string, CostLine>();
  for (const request of requests) {
    if (request.kind !== 'maquinaria') continue;
    for (const item of request.items) {
      if (!item.rental) continue;
      const mode = rentalMode(item.rental);
      const spec = item.spec.trim();
      const key = machineKey(item.description, spec, mode, item.unit);
      lines.set(key, {
        key,
        kind: 'maquinaria',
        name: item.description.trim(),
        specification: `${spec === '' ? UNSPECIFIED : spec} · ${mode}`,
        itemSpec: spec,
        unit: item.unit,
        mode,
        quantity: item.quantity,
      });
    }
  }
  return [...lines.values()].sort((a, b) => a.name.localeCompare(b.name, 'es', { sensitivity: 'base' }) || a.specification.localeCompare(b.specification, 'es'));
}

function itemIsLine(item: QuoteItem, line: CostLine): boolean {
  if (!same(item.description, line.name) || !same(item.spec, line.itemSpec) || item.unit !== line.unit) return false;
  return line.kind === 'maquinaria' ? item.rental !== undefined && rentalMode(item.rental) === line.mode : true;
}

/** A price written by hand: when it was seen, what it was and a note ("lista de precios del proveedor"). */
export type ManualPrice = { id: string; date: Day; price: number; note: string };

export type PricePoint = {
  id: string;
  date: Day;
  price: number;
  source: 'cotizacion' | 'manual';
  /** Who quoted it, or «Precio manual». */
  origin: string;
  /** The request it came from, or the note of a manual price. */
  detail: string;
  /** Last day the quote holds, or `null` when it was not written. */
  validUntil: Day | null;
  /** The validity passed before today. A price that expired still counts as the last one, and says so. */
  expired: boolean;
};

/**
 * Every price of a line, oldest first. A quote without a date of arrival is left out: it cannot be placed in the
 * history. Same day: quotes before manual prices, then by id, so the order never changes between renders.
 */
export function buildPriceHistory(line: CostLine, requests: readonly QuoteRequest[], manual: readonly ManualPrice[], today: Day): PricePoint[] {
  const points: PricePoint[] = [];
  for (const request of requests) {
    if (request.kind !== line.kind) continue;
    for (const item of request.items) {
      if (!itemIsLine(item, line)) continue;
      for (const invitee of request.invitees) {
        const price = invitee.prices[item.id];
        if (invitee.receivedAt === null || price === undefined || !Number.isFinite(price) || price <= 0) continue;
        const validUntil = invitee.validUntil ?? null;
        points.push({
          id: `q|${request.id}|${invitee.id}|${item.id}`,
          date: invitee.receivedAt,
          price,
          source: 'cotizacion',
          origin: invitee.name,
          detail: request.name,
          validUntil,
          expired: validUntil !== null && validUntil < today,
        });
      }
    }
  }
  for (const entry of manual) {
    if (!Number.isFinite(entry.price) || entry.price <= 0) continue;
    points.push({ id: `m|${entry.id}`, date: entry.date, price: entry.price, source: 'manual', origin: 'Precio manual', detail: entry.note, validUntil: null, expired: false });
  }
  const rank = (point: PricePoint) => (point.source === 'cotizacion' ? 0 : 1);
  return points.sort((a, b) => a.date.localeCompare(b.date) || rank(a) - rank(b) || a.id.localeCompare(b.id));
}

/** Change from `from` to `to` in percent. `null` when either is not known or `from` is not above zero: never 0 %. */
export function variationPct(from: number | null, to: number | null): number | null {
  if (from === null || to === null || !(from > 0) || !Number.isFinite(from) || !Number.isFinite(to)) return null;
  return ((to - from) / from) * 100;
}

export type Deviation = 'alza' | 'baja';

/** Whether a deviation from the budget is an alert, and which way. Strictly over the threshold; float noise does not tip it. */
export function deviationOf(pct: number | null): Deviation | null {
  if (pct === null || Math.abs(pct) <= ALERT_THRESHOLD_PCT + 1e-9) return null;
  return pct > 0 ? 'alza' : 'baja';
}

/** Where the budgeted price of a line comes from. */
export type BudgetSource = 'apu' | 'manual';
export type Budget = { price: number; source: BudgetSource };

const tokens = (text: string) => fold(text).split(/[^a-z0-9]+/).filter(Boolean);

/**
 * The price of a material in the APUs of the project: the first input of type material whose description has every
 * word of the material's name and whose unit is the same. `null` when none does. Only for materials; machinery has no APU.
 */
export function budgetFromApus(line: CostLine, apus: ApuMap): number | null {
  if (line.kind !== 'materiales') return null;
  const wanted = tokens(line.name);
  if (wanted.length === 0) return null;
  for (const apu of Object.values(apus)) {
    for (const input of apu.lines) {
      if (input.type !== 'material' || input.price <= 0 || !same(input.unit, line.unit)) continue;
      const words = new Set(tokens(input.description));
      if (wanted.every((word) => words.has(word))) return input.price;
    }
  }
  return null;
}

/** The APU wins; the price written by hand covers what no APU has. */
export function resolveBudget(line: CostLine, apus: ApuMap, manual: Readonly<Record<string, number>>): Budget | null {
  const fromApu = budgetFromApus(line, apus);
  if (fromApu !== null) return { price: fromApu, source: 'apu' };
  const written = manual[line.key];
  return written !== undefined && written > 0 ? { price: written, source: 'manual' } : null;
}

export type LineCost = {
  line: CostLine;
  budget: Budget | null;
  /** Oldest first. */
  history: PricePoint[];
  last: PricePoint | null;
  /** The price before the last one. `null` with a single price. */
  previous: PricePoint | null;
  /** Last price against the budget, in percent. `null` without both. */
  vsBudget: number | null;
  /** Last price against the one before. `null` with fewer than two prices. */
  vsPrevious: number | null;
  deviation: Deviation | null;
  /** Budgeted price times the quantity. `null` without the price or the quantity. */
  budgetedTotal: number | null;
  /** Last price times the quantity. `null` without the price or the quantity. */
  lastTotal: number | null;
};

function roundMoney(value: number, currency: Currency): number {
  const factor = 10 ** CURRENCY_DECIMALS[currency];
  return Math.round(Number((value * factor).toPrecision(15))) / factor;
}

export function buildLineCost(line: CostLine, budget: Budget | null, history: PricePoint[], currency: Currency): LineCost {
  const last = history.at(-1) ?? null;
  const previous = history.length > 1 ? (history.at(-2) ?? null) : null;
  const vsBudget = variationPct(budget?.price ?? null, last?.price ?? null);
  const times = (price: number | null) => (price === null || line.quantity === null || !(line.quantity > 0) ? null : roundMoney(price * line.quantity, currency));
  return {
    line,
    budget,
    history,
    last,
    previous,
    vsBudget,
    vsPrevious: variationPct(previous?.price ?? null, last?.price ?? null),
    deviation: deviationOf(vsBudget),
    budgetedTotal: times(budget?.price ?? null),
    lastTotal: times(last?.price ?? null),
  };
}

export type CostSummary = {
  /** Sum of the budgeted totals that exist. `null` when none does. */
  budgeted: number | null;
  /** True while some line has no budgeted total: the figure is then a part, not the whole. */
  budgetedPartial: boolean;
  last: number | null;
  lastPartial: boolean;
  /** Last minus budgeted, only over the lines that have both, so a missing price never shows up as a saving or a loss. */
  difference: number | null;
  /** The difference in percent of the budget of those same lines. */
  differencePct: number | null;
  /** True while some line is left out of the difference. */
  differencePartial: boolean;
  /** How many lines have a budgeted total, a last-price total, and both (the ones in the difference). */
  budgetedCount: number;
  lastCount: number;
  compared: number;
  total: number;
  /** Lines over the threshold. */
  alerts: number;
};

export function summarizeCosts(costs: readonly LineCost[]): CostSummary {
  const sum = (values: readonly number[]) => (values.length === 0 ? null : values.reduce((all, value) => all + value, 0));
  const budgetedValues = costs.flatMap((cost) => (cost.budgetedTotal === null ? [] : [cost.budgetedTotal]));
  const lastValues = costs.flatMap((cost) => (cost.lastTotal === null ? [] : [cost.lastTotal]));
  const both = costs.filter((cost) => cost.budgetedTotal !== null && cost.lastTotal !== null);
  const compareBudget = sum(both.map((cost) => cost.budgetedTotal ?? 0));
  const compareLast = sum(both.map((cost) => cost.lastTotal ?? 0));
  const difference = compareBudget === null || compareLast === null ? null : compareLast - compareBudget;
  return {
    budgeted: sum(budgetedValues),
    budgetedPartial: budgetedValues.length < costs.length,
    last: sum(lastValues),
    lastPartial: lastValues.length < costs.length,
    difference,
    differencePct: difference === null ? null : variationPct(compareBudget, compareLast),
    differencePartial: both.length < costs.length,
    budgetedCount: budgetedValues.length,
    lastCount: lastValues.length,
    compared: both.length,
    total: costs.length,
    alerts: costs.filter((cost) => cost.deviation !== null).length,
  };
}

/** Where the budgeted price is written, so the screen can say so. */
export const BUDGET_SOURCE_LABEL: Record<BudgetSource, string> = { apu: 'APU', manual: 'Manual' };

/** The general reference of the market: the annual change of the CChC price index of building materials, never per material. */
export const MARKET_REFERENCE = {
  label: 'Variación anual del índice de precios de materiales de la CChC (IPMIC)',
  pct: 5.2,
  period: 'julio 2026',
  status: 'sin confirmar',
  source: 'CChC, cchc.cl',
} as const;
