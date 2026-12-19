import { lineOf, totalsOf, type TenderState, type Totals } from '../itemizado/licitacion/compute';
import type { Prices } from '../itemizado/prices';
import type { ItemRow } from '../itemizado/rows';

/** The totals of the mandante's itemizado, with the lines computed by the module itself. */
export function computeLines(state: TenderState, rows: readonly ItemRow[], prices: Prices): Totals {
  const items = new Map(rows.map((row) => [row.key, row]));
  return totalsOf(state.rows.map((row) => lineOf(row, state, items, prices)));
}
