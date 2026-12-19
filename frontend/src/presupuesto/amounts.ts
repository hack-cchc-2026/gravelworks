import { parsePrice } from '../itemizado/money';

export type ParsedNumber = { ok: true; value: number } | { ok: false };

/** An amount of zero or more; an empty field is zero. */
export function parseAmount(text: string): ParsedNumber {
  const parsed = parsePrice(text);
  if (!parsed.ok) return { ok: false };
  return { ok: true, value: parsed.value ?? 0 };
}

export const AMOUNT_ERROR = 'Escribe un número igual o mayor que 0.';
export const PERCENT_ERROR = 'Escribe un número entre 0 y 100.';
