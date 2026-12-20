/** Currency in which the unit prices of a project are written. Switching it converts them with the value of the UF (see `CurrencyToggle`). */
export type Currency = 'CLP' | 'UF';

export const DEFAULT_CURRENCY: Currency = 'CLP';

export const CURRENCIES: readonly Currency[] = ['CLP', 'UF'];

/** What the selector shows. */
export const CURRENCY_LABEL: Record<Currency, string> = { CLP: '$', UF: 'UF' };

/** Chilean pesos have no decimals; UF has two. */
export const CURRENCY_DECIMALS: Record<Currency, number> = { CLP: 0, UF: 2 };

const formatters = new Map<Currency, Intl.NumberFormat>();

function formatter(currency: Currency): Intl.NumberFormat {
  let found = formatters.get(currency);
  if (!found) {
    const decimals = CURRENCY_DECIMALS[currency];
    found = new Intl.NumberFormat('es-CL', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
    formatters.set(currency, found);
  }
  return found;
}

/** The number alone, with the separators of es-CL: "1.234.567" or "1.234,56". */
export function formatAmount(value: number, currency: Currency): string {
  return formatter(currency).format(value);
}

/** "$1.234.567" or "UF 1.234,56". */
export function formatMoney(value: number, currency: Currency): string {
  const amount = formatAmount(value, currency);
  return currency === 'CLP' ? `$${amount}` : `UF ${amount}`;
}

export function isCurrency(value: unknown): value is Currency {
  return value === 'CLP' || value === 'UF';
}

export type ParsedPrice = { ok: true; value: number | null } | { ok: false };

const THOUSANDS_ONLY = /^\d{1,3}(\.\d{3})+$/;
const PLAIN_NUMBER = /^\d+(\.\d+)?$/;

/**
 * What a person typed as a price: "1500", "1.500", "1.500,5" or "0,25".
 * Empty is "no price" (`value: null`); anything that is not a number of zero or more is not valid.
 * Dots only group thousands when the text looks grouped ("1.500"); a lone "1.5" is read as one and a half.
 */
export function parsePrice(text: string): ParsedPrice {
  const clean = text.trim().replace(/^(\$|UF)\s*/i, '').replace(/\s+/g, '');
  if (clean === '') return { ok: true, value: null };

  let normal: string;
  if (clean.includes(',')) {
    if (clean.indexOf(',') !== clean.lastIndexOf(',')) return { ok: false };
    normal = clean.replace(/\./g, '').replace(',', '.');
  } else if (THOUSANDS_ONLY.test(clean)) {
    normal = clean.replace(/\./g, '');
  } else {
    normal = clean;
  }

  if (!PLAIN_NUMBER.test(normal)) return { ok: false };
  const value = Number(normal);
  if (!Number.isFinite(value) || value < 0) return { ok: false };
  return { ok: true, value };
}

/** A stored price written back the way it is typed: "1.500" or "0,25". */
export function priceToText(value: number): string {
  return new Intl.NumberFormat('es-CL', { maximumFractionDigits: 6 }).format(value);
}
