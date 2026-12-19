/**
 * Calendar days as "aaaa-mm-dd" text. A day is not a moment: it is read as UTC midnight so adding days and
 * counting between two days never moves with the time zone or the clock change.
 */
export type Day = string;

const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;
const MS_PER_DAY = 86_400_000;

function parts(day: Day): [number, number, number] | null {
  const match = DAY.exec(day);
  if (!match) return null;
  const [year, month, date] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const check = new Date(Date.UTC(year, month - 1, date));
  // Rejects "2026-02-31": the date would roll over into March.
  return check.getUTCFullYear() === year && check.getUTCMonth() === month - 1 && check.getUTCDate() === date ? [year, month, date] : null;
}

export function isDay(value: unknown): value is Day {
  return typeof value === 'string' && parts(value) !== null;
}

function toUtc(day: Day): number {
  const found = parts(day);
  if (!found) throw new RangeError(`Fecha no válida: ${day}`);
  return Date.UTC(found[0], found[1] - 1, found[2]);
}

function fromUtc(ms: number): Day {
  const date = new Date(ms);
  const pad = (value: number, size = 2) => String(value).padStart(size, '0');
  return `${pad(date.getUTCFullYear(), 4)}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
}

/** Today in the local calendar of the person. */
export function todayDay(now: Date = new Date()): Day {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${String(now.getFullYear()).padStart(4, '0')}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** The day `count` days after `day`; a negative count goes back. */
export function addDays(day: Day, count: number): Day {
  return fromUtc(toUtc(day) + count * MS_PER_DAY);
}

/** Whole days from `from` to `to`: positive when `to` is later. */
export function diffDays(from: Day, to: Day): number {
  return Math.round((toUtc(to) - toUtc(from)) / MS_PER_DAY);
}

/** "18-12-2026", the way it is written in Chile. Empty for a missing or invalid day. */
export function formatDay(day: Day | null | undefined): string {
  const found = day ? parts(day) : null;
  if (!found) return '';
  return `${String(found[2]).padStart(2, '0')}-${String(found[1]).padStart(2, '0')}-${String(found[0]).padStart(4, '0')}`;
}

/** "hoy", "mañana", "en 3 días", "hace 2 días". */
export function relativeDay(from: Day, to: Day): string {
  const days = diffDays(from, to);
  if (days === 0) return 'hoy';
  if (days === 1) return 'mañana';
  if (days === -1) return 'ayer';
  return days > 0 ? `en ${days} días` : `hace ${-days} días`;
}
