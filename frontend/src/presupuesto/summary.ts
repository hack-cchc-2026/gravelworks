import type { Currency } from '../itemizado/money';
import { roundMoney } from './apu';

/** Percentages of the offer, as typed (15 means 15 %). */
export type Percentages = { gg: number; utilidades: number; imprevistos: number };

export const DEFAULT_PERCENTAGES: Percentages = { gg: 15, utilidades: 10, imprevistos: 0 };

/** IVA in Chile. */
export const IVA_PERCENT = 19;

export type OfferSummary = {
  directCost: number;
  gg: number;
  utilidades: number;
  imprevistos: number;
  neto: number;
  iva: number;
  total: number;
};

/**
 * The offer from the direct cost. Each line is rounded to what the currency shows and the next ones add the rounded
 * lines, so every figure checks by hand:
 * - gastos generales: % of the direct cost;
 * - utilidades: % of the direct cost plus gastos generales;
 * - imprevistos: % of the direct cost;
 * - neto: the four lines added; IVA: 19 % of the neto; total: neto plus IVA.
 *
 * `ggPercent` is the percentage of gastos generales that comes from the detail of the Gastos tab. A number takes the
 * place of `percentages.gg`; `null` or nothing keeps the flat one.
 */
export function summarizeOffer(directCost: number, percentages: Percentages, currency: Currency, ggPercent: number | null = null): OfferSummary {
  const base = roundMoney(directCost, currency);
  const of = (amount: number, percent: number) => roundMoney((amount * percent) / 100, currency);
  const gg = of(base, ggPercent ?? percentages.gg);
  const utilidades = of(base + gg, percentages.utilidades);
  const imprevistos = of(base, percentages.imprevistos);
  const neto = roundMoney(base + gg + utilidades + imprevistos, currency);
  const iva = of(neto, IVA_PERCENT);
  return { directCost: base, gg, utilidades, imprevistos, neto, iva, total: roundMoney(neto + iva, currency) };
}

/** Share of the direct cost, 0 to 100. `null` when there is no cost to share. */
export function incidence(subtotal: number | null, directCost: number): number | null {
  if (subtotal === null || directCost <= 0) return null;
  return (subtotal / directCost) * 100;
}

const percentFormat = new Intl.NumberFormat('es-CL', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/** "12,3 %". */
export function formatPercent(value: number): string {
  return `${percentFormat.format(value)} %`;
}

export type ParsedPercent = { ok: true; value: number } | { ok: false };

/** What a person typed as a percentage: "15", "7,5" or "12.5 %". It must be between 0 and 100. */
export function parsePercent(text: string): ParsedPercent {
  const clean = text.trim().replace(/%$/, '').trim().replace(/\s+/g, '');
  if (clean === '') return { ok: false };
  const normal = clean.includes(',') ? clean.replace(/\./g, '').replace(',', '.') : clean;
  if (!/^\d+(\.\d+)?$/.test(normal)) return { ok: false };
  const value = Number(normal);
  return Number.isFinite(value) && value <= 100 ? { ok: true, value } : { ok: false };
}

/** A stored percentage written back the way it is typed: "15" or "7,5". */
export function percentToText(value: number): string {
  return new Intl.NumberFormat('es-CL', { maximumFractionDigits: 2 }).format(value);
}

/** Price per m²: an amount divided by the built area. `null` when there is no area to divide by. */
export function pricePerArea(amount: number, area: number | null, currency: Currency): number | null {
  if (area === null || area <= 0) return null;
  return roundMoney(amount / area, currency);
}

/** Rows that are left out of the direct cost: not measured yet, or measured and without a price. A missing price is not zero. */
export function missingRows(summary: { pendingRows: number; unpricedRows: number }): number {
  return summary.pendingRows + summary.unpricedRows;
}

/** The total is partial while some row is left out. */
export function totalLabel(missing: number): string {
  return missing > 0 ? 'Total parcial' : 'Total';
}

/** "Falta 1 fila por incluir." / "Faltan 3 filas por incluir." Empty when nothing is missing. */
export function missingText(missing: number): string {
  if (missing <= 0) return '';
  return missing === 1 ? 'Falta 1 fila por incluir.' : `Faltan ${missing} filas por incluir.`;
}
