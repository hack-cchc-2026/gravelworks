/** Calendar days written as "YYYY-MM-DD". All the math is done in UTC so a time zone or a daylight-saving change never moves a day. */
export type Day = string;

const DAY_MS = 24 * 60 * 60 * 1000;
const DAY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

function toUtc(day: Day): number | null {
  const match = DAY_PATTERN.exec(day);
  if (!match) return null;
  const [, year, month, date] = match;
  const time = Date.UTC(Number(year), Number(month) - 1, Number(date));
  const back = new Date(time);
  // Rejects "2026-02-31", which Date would roll over to March.
  if (back.getUTCFullYear() !== Number(year) || back.getUTCMonth() !== Number(month) - 1 || back.getUTCDate() !== Number(date)) return null;
  return time;
}

export function isDay(value: unknown): value is Day {
  return typeof value === 'string' && toUtc(value) !== null;
}

function fromUtc(time: number): Day {
  return new Date(time).toISOString().slice(0, 10);
}

/** Today in the local calendar of the person, not in UTC. */
export function todayOf(now: Date = new Date()): Day {
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const date = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${date}`;
}

/** The day `count` days after `day` (before it when negative). */
export function addDays(day: Day, count: number): Day {
  const time = toUtc(day);
  if (time === null) throw new Error(`Invalid day: ${day}`);
  return fromUtc(time + count * DAY_MS);
}

/** Whole days from `from` to `to`: positive when `to` is later. */
export function daysBetween(from: Day, to: Day): number {
  const start = toUtc(from);
  const end = toUtc(to);
  if (start === null || end === null) throw new Error(`Invalid day: ${from} / ${to}`);
  return Math.round((end - start) / DAY_MS);
}

const dayFormat = new Intl.DateTimeFormat('es-CL', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

/** "18 dic 2026". Empty for a value that is not a day. */
export function formatDay(day: Day): string {
  const time = toUtc(day);
  return time === null ? '' : dayFormat.format(time).replace(/\./g, '');
}
