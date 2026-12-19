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
export type Apu = { lines: ApuLine[] };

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

/** Where the unit price of a row comes from. An APU that adds up to zero is not a price. */
export type PriceSource = 'apu' | 'manual' | 'none';

export function priceSource(apu: Apu | undefined, price: number | undefined, currency: Currency): PriceSource {
  if (apuTotal(apu, currency) > 0) return 'apu';
  return price === undefined ? 'none' : 'manual';
}

export const PRICE_SOURCE_LABEL: Record<Exclude<PriceSource, 'none'>, string> = { apu: 'APU', manual: 'Manual' };

export function newLine(id: string, type: ApuLineType): ApuLine {
  return { id, type, description: '', unit: '', yield: 0, price: 0 };
}

/** A copy of an APU for another row: same lines, new ids. */
export function copyApu(apu: Apu, makeId: () => string): Apu {
  return { lines: apu.lines.map((line) => ({ ...line, id: makeId() })) };
}

/**
 * The price the itemizado must hold for a row: the APU total. `undefined` when the row has no APU or it adds up to
 * nothing yet: the price already there (manual) is left alone, and a price of 0 is never written.
 */
export function priceFromApu(apu: Apu | undefined, currency: Currency): number | undefined {
  const total = apuTotal(apu, currency);
  return total > 0 ? total : undefined;
}
