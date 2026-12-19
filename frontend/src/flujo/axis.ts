import type { Currency } from '../itemizado/money';

const TICKS = 4;

const compactFormat = new Intl.NumberFormat('es-CL', { notation: 'compact', maximumFractionDigits: 1 });

/** "1,2 M", "950 k": the axis has little room, the tooltip and the table carry the exact amounts. */
export function compactAmount(value: number, currency: Currency): string {
  const text = compactFormat.format(value);
  return currency === 'CLP' ? `$${text}` : text;
}

/** A round step so the axis has about `ticks` lines: 1, 2, 2,5 or 5 times a power of ten. */
export function niceStep(range: number, ticks: number): number {
  if (!(range > 0)) return 1;
  const raw = range / ticks;
  const power = 10 ** Math.floor(Math.log10(raw));
  const unit = raw / power;
  const factor = unit <= 1 ? 1 : unit <= 2 ? 2 : unit <= 2.5 ? 2.5 : unit <= 5 ? 5 : 10;
  return factor * power;
}

/** The lines of the axis, from the lowest to the highest, with 0 always among them. */
export function axisTicks(min: number, max: number): number[] {
  const step = niceStep(max - min, TICKS);
  const first = Math.floor(min / step) * step;
  const last = Math.ceil(max / step) * step;
  const ticks: number[] = [];
  for (let value = first; value <= last + step / 2; value += step) ticks.push(Math.round(value / step) * step);
  return ticks;
}
