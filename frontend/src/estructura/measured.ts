import type { ItemRow } from '../itemizado/rows';
import { elementOf, type ElementKey } from '../materiales/elements';

export type Measured = {
  /** m² of slab measured, or `null` when no slab has a measure. */
  slabArea: number | null;
  /** m of wall measured, or `null` when no wall has a measure. */
  wallLength: number | null;
};

/**
 * The totals the itemizado already has: the area (m²) of the conditions that are slabs and the length (m) of the ones
 * that are walls. A row not measured adds nothing and does not become zero; with none measured the answer is `null`.
 */
export function measuredTotals(rows: readonly ItemRow[], elements: Readonly<Record<string, ElementKey>>): Measured {
  let slab: number | null = null;
  let wall: number | null = null;
  const seen = new Set<string>();
  for (const row of rows) {
    if (row.value === null || row.pending !== null) continue;
    const element = elementOf(row.conditionId, row.name, elements);
    if (element === 'losas' && row.uom === 'SM' && !seen.has(`s|${row.conditionId}`)) {
      // One area per condition: a condition with two area quantities is counted once.
      seen.add(`s|${row.conditionId}`);
      slab = (slab ?? 0) + row.value;
    } else if (element === 'muros' && row.uom === 'LM' && !seen.has(`w|${row.conditionId}`)) {
      seen.add(`w|${row.conditionId}`);
      wall = (wall ?? 0) + row.value;
    }
  }
  return { slabArea: slab, wallLength: wall };
}
