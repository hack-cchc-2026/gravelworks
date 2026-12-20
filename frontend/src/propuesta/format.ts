import { decimalToNumber, type Decimal, type ItemOut, type StudyStatus } from '../api/estudio';
import type { Currency } from '../api/propuesta';

export const STUDY_STATUS_LABEL: Record<StudyStatus, string> = {
  cubicado: 'Cubicada',
  calculado: 'Calculada',
  estimado: 'Estimada',
  parcial: 'Parcial',
  pendiente: 'Pendiente',
};

export const STUDY_STATUS_TONE: Record<StudyStatus, string> = {
  cubicado: 'gw-badge--success',
  calculado: 'gw-badge--success',
  estimado: 'gw-badge--warning',
  parcial: 'gw-badge--warning',
  pendiente: 'gw-badge--outline',
};

/** What a figure the server did not give reads as: never 0. */
export const NO_FIGURE = '—';

const quantityFormat = new Intl.NumberFormat('es-CL', { maximumFractionDigits: 2 });
const moneyFormat: Record<Currency, Intl.NumberFormat> = {
  CLP: new Intl.NumberFormat('es-CL', { maximumFractionDigits: 0 }),
  UF: new Intl.NumberFormat('es-CL', { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
};
/** A unit price in UF keeps up to 4 decimals: «0,0430 UF» rounded to 2 would hide the price the subtotal used. */
const unitPriceUf = new Intl.NumberFormat('es-CL', { minimumFractionDigits: 2, maximumFractionDigits: 4 });

/** A quantity of the study: «1.680,5», or «pendiente» when it has none. */
export function formatQuantity(value: Decimal | null): string {
  const n = decimalToNumber(value);
  return n === null ? 'pendiente' : quantityFormat.format(n);
}

/** An amount (a subtotal or a total): «$ 1.234.567» or «179.708,53 UF», or «—» when the server did not value it. */
export function formatMoney(value: Decimal | null, currency: Currency): string {
  const n = decimalToNumber(value);
  if (n === null) return NO_FIGURE;
  return currency === 'CLP' ? `$ ${moneyFormat.CLP.format(n)}` : `${moneyFormat.UF.format(n)} UF`;
}

/** A unit price: like an amount, but in UF with up to 4 decimals («0,043 UF»), so small prices are not rounded away. */
export function formatUnitPrice(value: Decimal | null, currency: Currency): string {
  const n = decimalToNumber(value);
  if (n === null || currency === 'CLP') return formatMoney(value, currency);
  return `${unitPriceUf.format(n)} UF`;
}

/** A percentage of the budget: «20 %». */
export function formatPct(value: Decimal): string {
  const n = decimalToNumber(value);
  return n === null ? NO_FIGURE : `${quantityFormat.format(n)} %`;
}

type Contribution = { name?: unknown; value?: unknown; unit?: unknown; evidence?: { document?: unknown; locator?: unknown } | null };

const text = (value: unknown): string | null => (typeof value === 'string' && value.trim() ? value.trim() : typeof value === 'number' ? String(value) : null);

/**
 * Where the quantity of a partida comes from, as short lines: its formula, then each contribution with its document
 * and place. Empty when the partida has none (a pending one).
 */
export function evidenceLines(item: ItemOut): string[] {
  const lines: string[] = [];
  if (item.review.formula) lines.push(`Fórmula: ${item.review.formula}`);
  for (const raw of item.review.contributions as Contribution[]) {
    const name = text(raw.name);
    const value = text(raw.value);
    const unit = text(raw.unit);
    const where = [text(raw.evidence?.document), text(raw.evidence?.locator)].filter(Boolean).join(' · ');
    const head = name && value ? `${name} = ${value}${unit ? ` ${unit}` : ''}` : (name ?? value);
    const line = [head, where].filter(Boolean).join(' — ');
    if (line) lines.push(line);
  }
  return lines;
}
