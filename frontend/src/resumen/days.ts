/** A calendar day, `YYYY-MM-DD`. The saved modules (Gestión, Cotizaciones) write their dates this way. */
export type Day = string;

const DAY = /^\d{4}-\d{2}-\d{2}$/;

export function isDay(value: unknown): value is Day {
  if (typeof value !== 'string' || !DAY.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

const pad = (value: number) => String(value).padStart(2, '0');

/** Today in the local calendar of the person who is looking. */
export function todayDay(now: Date = new Date()): Day {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

const toMs = (day: Day) => new Date(`${day}T00:00:00Z`).getTime();

export function addDays(day: Day, count: number): Day {
  return new Date(toMs(day) + count * 86_400_000).toISOString().slice(0, 10);
}

/** Days from `from` to `to`: positive when `to` is later. */
export function diffDays(from: Day, to: Day): number {
  return Math.round((toMs(to) - toMs(from)) / 86_400_000);
}

const shortFormat = new Intl.DateTimeFormat('es-CL', { day: 'numeric', month: 'short', timeZone: 'UTC' });

/** "22 dic". */
export function formatDayShort(day: Day): string {
  return shortFormat.format(new Date(`${day}T00:00:00Z`)).replace(/\./g, '');
}

/** "hoy", "mañana", "en 5 días", "hace 2 días". */
export function relativeDay(today: Day, day: Day): string {
  const diff = diffDays(today, day);
  if (diff === 0) return 'hoy';
  if (diff === 1) return 'mañana';
  if (diff === -1) return 'ayer';
  return diff > 0 ? `en ${diff} días` : `hace ${-diff} días`;
}
