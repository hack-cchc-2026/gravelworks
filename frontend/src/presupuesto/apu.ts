import { CURRENCY_DECIMALS, type Currency } from '../itemizado/money';

/** The four kinds of input of an APU, in the order they are shown and exported. */
export type ApuLineType = 'material' | 'labor' | 'equipment' | 'subcontract';

export const APU_LINE_TYPES: readonly ApuLineType[] = ['material', 'labor', 'equipment', 'subcontract'];

export const APU_TYPE_LABEL: Record<ApuLineType, string> = {
  material: 'Materiales',
  labor: 'Mano de obra',
  equipment: 'Equipos y herramientas',
  subcontract: 'Subcontratos',
};

/** One input of an APU: what it takes to produce one unit of the partida. */
export type ApuLine = {
  id: string;
  type: ApuLineType;
  description: string;
  /** Unit of the input itself ("kg", "HH", "m³"), free text. */
  unit: string;
  /** Amount of the input per unit of the partida (the "rendimiento" or "cantidad"). */
  yield: number;
  /** Price of one unit of the input, in the currency of the project. */
  price: number;
};

/** The analysis of the unit price of one itemizado row. It always has at least one line. */
export type Apu = {
  lines: ApuLine[];
  /** Where the lines came from when they started from a reference ("Referencia: edificio habitacional, ejemplo"). */
  origin?: string;
};

/** APUs of a project by the key of the itemizado row (`priceKey(conditionId, qkey)`). */
export type ApuMap = Readonly<Record<string, Apu>>;

/** Money rounded to what the currency shows: whole pesos, or two decimals for UF. */
export function roundMoney(value: number, currency: Currency): number {
  const factor = 10 ** CURRENCY_DECIMALS[currency];
  // toPrecision drops float noise (1,005 × 100 = 100,49999999999999) so a half rounds up as written on paper.
  return Math.round(Number((value * factor).toPrecision(15))) / factor;
}

/** Yield times price, rounded like any amount, so the lines of an APU add up by hand. */
export function lineSubtotal(line: Pick<ApuLine, 'yield' | 'price'>, currency: Currency): number {
  return roundMoney(line.yield * line.price, currency);
}

export function sumLines(lines: readonly ApuLine[], currency: Currency): number {
  return lines.reduce((sum, line) => sum + lineSubtotal(line, currency), 0);
}

/** The unit price of the row: the sum of its line subtotals. */
export function apuTotal(apu: Apu | undefined, currency: Currency): number {
  return apu ? roundMoney(sumLines(apu.lines, currency), currency) : 0;
}

/** Subtotal of each kind of input, always the four of them. */
export function apuTotalsByType(apu: Apu | undefined, currency: Currency): Record<ApuLineType, number> {
  const totals: Record<ApuLineType, number> = { material: 0, labor: 0, equipment: 0, subcontract: 0 };
  for (const line of apu?.lines ?? []) totals[line.type] += lineSubtotal(line, currency);
  for (const type of APU_LINE_TYPES) totals[type] = roundMoney(totals[type], currency);
  return totals;
}

/**
 * Where the unit price of a row comes from. The price the itemizado holds is the one that counts:
 * - `apu`: it is the total of the APU;
 * - `manual`: the row has no APU that adds up to something, so the price was typed by hand;
 * - `diverged`: the row has an APU, but someone typed another price in the itemizado;
 * - `unapplied`: the row has an APU and no price yet;
 * - `none`: no APU and no price.
 */
export type PriceSource = 'apu' | 'manual' | 'diverged' | 'unapplied' | 'none';

export function priceSource(apu: Apu | undefined, price: number | undefined, currency: Currency): PriceSource {
  const total = apuTotal(apu, currency);
  if (total > 0) {
    if (price === undefined) return 'unapplied';
    return roundMoney(price, currency) === total ? 'apu' : 'diverged';
  }
  return price === undefined ? 'none' : 'manual';
}

export const PRICE_SOURCE_LABEL: Record<Exclude<PriceSource, 'none' | 'unapplied'>, string> = {
  apu: 'APU',
  manual: 'Manual',
  diverged: 'Manual (distinto del APU)',
};

/**
 * Whether a change to the APU may rewrite the price of the row: only when the price was the APU's (or there was
 * neither). A price someone typed by hand is never overwritten by an edit; it takes "Usar APU".
 */
export function followsApu(before: Apu | undefined, price: number | undefined, currency: Currency): boolean {
  const source = priceSource(before, price, currency);
  return source === 'apu' || source === 'none' || source === 'unapplied';
}

export function newLine(id: string, type: ApuLineType): ApuLine {
  return { id, type, description: '', unit: '', yield: 0, price: 0 };
}

/** A copy of an APU for another row: same lines, new ids. */
export function copyApu(apu: Apu, makeId: () => string): Apu {
  return { ...apu, lines: apu.lines.map((line) => ({ ...line, id: makeId() })) };
}

/**
 * The price the itemizado must hold for a row: the APU total. `undefined` when the row has no APU or it adds up to
 * nothing yet: the price already there (manual) is left alone, and a price of 0 is never written.
 */
export function priceFromApu(apu: Apu | undefined, currency: Currency): number | undefined {
  const total = apuTotal(apu, currency);
  return total > 0 ? total : undefined;
}
