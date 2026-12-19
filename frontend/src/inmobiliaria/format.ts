import { isDay, type Day } from '../gestion/dates';
import { formatAmount, formatMoney, parsePrice } from '../itemizado/money';

export const pesos = (value: number): string => formatMoney(Math.round(value), 'CLP');

/** "$2.400 millones" for a large amount; the full amount under a million. */
export function millones(value: number): string {
  const abs = Math.abs(value);
  return abs >= 1_000_000 ? `${value < 0 ? '-' : ''}$${formatAmount(Math.round(abs / 1_000_000), 'CLP')} millones` : pesos(value);
}

export const uf = (value: number): string => formatMoney(value, 'UF');

export const percentText = (value: number, decimals = 0): string => `${new Intl.NumberFormat('es-CL', { minimumFractionDigits: decimals, maximumFractionDigits: decimals }).format(value)} %`;

/** A whole number of pesos or UF from typed text; `null` when it is not a number of zero or more. */
export function parseAmount(text: string): number | null {
  const parsed = parsePrice(text);
  return parsed.ok && parsed.value !== null ? parsed.value : null;
}

export const newId = (prefix: string): string => `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export const textValue = (day: Day | null): string => day ?? '';
export const dayOrNull = (text: string): Day | null => (isDay(text) ? text : null);
