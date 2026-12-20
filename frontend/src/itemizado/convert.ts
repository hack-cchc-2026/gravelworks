import type { Apu, ApuMap } from '../presupuesto/apu';
import type { Currency } from './money';
import type { Prices } from './prices';

/** Digits kept when converting: whole pesos; UF keeps four so a unit price of a few pesos does not turn into zero. */
const KEPT_DECIMALS: Record<Currency, number> = { CLP: 0, UF: 4 };

/**
 * One amount from `from` to `to`, with `ufValue` pesos per UF. Same currency returns it as it is.
 * `ufValue` must be a finite number above zero.
 */
export function convertAmount(value: number, from: Currency, to: Currency, ufValue: number): number {
  if (from === to) return value;
  const raw = to === 'UF' ? value / ufValue : value * ufValue;
  const factor = 10 ** KEPT_DECIMALS[to];
  return Math.round(raw * factor) / factor;
}

export function convertPrices(prices: Prices, from: Currency, to: Currency, ufValue: number): Record<string, number> {
  const next: Record<string, number> = {};
  for (const [key, value] of Object.entries(prices)) next[key] = convertAmount(value, from, to, ufValue);
  return next;
}

export function convertApus(apus: ApuMap, from: Currency, to: Currency, ufValue: number): Record<string, Apu> {
  const next: Record<string, Apu> = {};
  for (const [key, apu] of Object.entries(apus)) {
    next[key] = { ...apu, lines: apu.lines.map((line) => ({ ...line, price: convertAmount(line.price, from, to, ufValue) })) };
  }
  return next;
}

/** How many amounts a change of currency would touch: unit prices plus APU lines with a price. */
export function pricedCount(prices: Prices, apus: ApuMap): number {
  const apuLines = Object.values(apus).reduce((sum, apu) => sum + apu.lines.filter((line) => line.price > 0).length, 0);
  return Object.keys(prices).length + apuLines;
}
