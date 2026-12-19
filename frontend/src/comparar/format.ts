import { formatMoney, type Currency } from '../itemizado/money';
import { formatQuantityValue } from '../lib/quantities';
import type { ChangeStatus } from './diff';

/** "+4,80", "-2" or "0": a difference with its sign. */
export function formatSignedQuantity(value: number | null, uom: string): string {
  const text = formatQuantityValue(value, uom);
  return value !== null && value > 0 && text !== '0' && !/^0[,.]0+$/.test(text) ? `+${text}` : text;
}

const percentFormat = new Intl.NumberFormat('es-CL', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/** "+9,2 %", "-8,3 %". */
export function formatPercent(value: number): string {
  const text = percentFormat.format(Math.abs(value));
  if (text === '0,0') return '0,0 %';
  return `${value > 0 ? '+' : '-'}${text} %`;
}

/** "+$150.000", "-$150.000" or "$0". */
export function formatSignedMoney(value: number, currency: Currency): string {
  const text = formatMoney(Math.abs(value), currency);
  if (value === 0 || /^(\$|UF )0([,.]0+)?$/.test(text)) return text;
  return `${value > 0 ? '+' : '-'}${text}`;
}

export const STATUS_LABEL: Record<ChangeStatus, string> = {
  changed: 'Cambió',
  same: 'Sin cambio',
  added: 'Nueva',
  removed: 'Eliminada',
  pending: 'Pendiente',
};
