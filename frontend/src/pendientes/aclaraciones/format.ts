import { formatQuantityValue, roundQuantity } from '../../lib/quantities';
import { formatDecimal, inchesToFeetInches, inchesToMeters, type LengthUnit } from '../../conditions/dimensions';
import { formatMoney, type Currency } from '../../itemizado/money';
import type { Consulta } from '../list';

/** What a consulta says, in a line: the question of an own one, or the partida and what it lacks. */
export function consultaLabel(item: Consulta): string {
  if (item.kind === 'propia') return item.question.trim() === '' ? 'Consulta propia sin texto' : item.question.trim();
  return item.reason === '' ? item.title : `${item.title}: ${item.reason}`;
}

/** "N.º 14" for a number; a reference with letters ("Circular 3") is shown as it was written. */
export function referenceLabel(reference: string): string {
  const clean = reference.trim();
  return /^\d+$/.test(clean) ? `N.º ${clean}` : clean;
}

/** "la aclaración N.º 14" / "la aclaración Circular 3". */
export function referenceText(reference: string): string {
  return `la aclaración ${referenceLabel(reference)}`;
}

/** "+$1.234.000", "-$500", "$0". */
export function formatSignedMoney(value: number, currency: Currency): string {
  if (value > 0) return `+${formatMoney(value, currency)}`;
  if (value < 0) return `-${formatMoney(-value, currency)}`;
  return formatMoney(0, currency);
}

/** "+3,64", "-1,20", "0,00": the sign makes a rise or a fall clear at a glance. */
export function formatSignedQuantity(value: number, uom: string): string {
  const rounded = roundQuantity(value, uom);
  if (rounded === 0) return formatQuantityValue(0, uom);
  return `${rounded > 0 ? '+' : '-'}${formatQuantityValue(Math.abs(rounded), uom)}`;
}

const percentFormatter = new Intl.NumberFormat('es-CL', { maximumFractionDigits: 1 });

/** "+20 %", "-5,5 %". */
export function formatPercent(value: number): string {
  const text = percentFormatter.format(Math.abs(value));
  if (text === '0') return '0 %';
  return `${value > 0 ? '+' : '-'}${text} %`;
}

/** A dimension stored in inches, written in the unit the person works in: "0,15 m" or "2 ft 6 in". */
export function formatDimension(inches: number | null, unit: LengthUnit): string {
  if (inches === null) return 'Sin dato';
  if (unit === 'm') return `${formatDecimal(inchesToMeters(inches))} m`;
  const { feet, inches: rest } = inchesToFeetInches(inches);
  return `${feet} ft ${formatDecimal(rest)} in`;
}

const dayFormat = new Intl.DateTimeFormat('es-CL', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

/** "10 dic 2026" for `2026-12-10`. A day has no hour, so it is read as UTC and never slips to the day before. */
export function formatDay(day: string): string {
  const date = new Date(`${day}T00:00:00Z`);
  return Number.isNaN(date.getTime()) ? day : dayFormat.format(date).replace(/\./g, '');
}

/** Today as `YYYY-MM-DD`, in the local calendar. */
export function today(now: Date = new Date()): string {
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}
