import type { QuoteItem } from './model';
import { UNSPECIFIED } from './model';

const quantityFormat = new Intl.NumberFormat('es-CL', { maximumFractionDigits: 2 });

/** "240" or "1.200,5"; «—» when it is not known, never zero. */
export function formatItemQuantity(quantity: number | null): string {
  return quantity === null ? '—' : quantityFormat.format(quantity);
}

/** The specification of an item, or «Falta especificar». */
export function specText(item: Pick<QuoteItem, 'spec'>): string {
  return item.spec.trim() === '' ? UNSPECIFIED : item.spec.trim();
}
