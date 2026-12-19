import type { Currency } from '../itemizado/money';
import { formatMoney } from '../itemizado/money';
import { inchesToMeters } from '../conditions/dimensions';

const formatters = new Map<number, Intl.NumberFormat>();

/** A number with the separators of Chile and at most `decimals` decimals: «1.234,5». */
export function num(value: number, decimals = 2): string {
  let found = formatters.get(decimals);
  if (!found) {
    found = new Intl.NumberFormat('es-CL', { minimumFractionDigits: 0, maximumFractionDigits: decimals });
    formatters.set(decimals, found);
  }
  return found.format(value);
}

/** Inches stored in a partida, written in metres: «2,40 m». */
export function metros(inches: number): string {
  return `${new Intl.NumberFormat('es-CL', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(inchesToMeters(inches))} m`;
}

export const money = (value: number, currency: Currency): string => formatMoney(Math.round(value), currency);

export const percent = (value: number): string => `${num(value, 1)} %`;

/** «1 partida» / «3 partidas». */
export const count = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;
