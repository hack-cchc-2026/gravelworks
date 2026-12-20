import type { ItemRow } from '../itemizado/rows';
import { elementOf, type ElementKey } from '../materiales/elements';

import type { Level } from '../vista3d/building/types';

export type Measured = {
  /** m² of slab measured, or `null` when no slab has a measure. */
  slabArea: number | null;
  /** m of wall measured, or `null` when no wall has a measure. */
  wallLength: number | null;
};

/**
 * A partida whose name says losa is a slab even when its name files it under another element, like «Losa o radier»
 * under fundaciones; unless a person moved it to another element.
 */
const SLAB_NAME = /\blosas?\b/i;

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
    if ((element === 'losas' || (elements[row.conditionId] === undefined && SLAB_NAME.test(row.name))) && row.uom === 'SM' && !seen.has(`s|${row.conditionId}`)) {
      // One area per condition: a condition with two area quantities is counted once.
      seen.add(`s|${row.conditionId}`);
      slab = (slab ?? 0) + row.value;
    } else if (element === 'muros' && row.uom === 'LM' && !seen.has(`w|${row.conditionId}`)) {
      seen.add(`w|${row.conditionId}`);
      wall = (wall ?? 0) + row.value;
    }
  }
  // Two decimals, like the itemizado shows them.
  const round = (value: number | null) => (value === null ? null : Math.round(value * 100) / 100);
  return { slabArea: round(slab), wallLength: round(wall) };
}

/** The default floor height when the building has none (the cota by default of the app). */
export const DEFAULT_FLOOR_HEIGHT = 2.34;

/**
 * What the levels of the building say: how many there are and the height of a floor (the rise of the highest floor
 * over the lowest, shared among the floors in between). `null` where they do not say: with one level there is no height.
 */
export function buildingStoreys(levels: readonly Level[]): { count: number | null; floorHeight: number | null } {
  if (levels.length === 0) return { count: null, floorHeight: null };
  const elevations = levels.map((level) => level.elevation);
  const rise = Math.max(...elevations) - Math.min(...elevations);
  return { count: levels.length, floorHeight: levels.length > 1 && rise > 0 ? Math.round((rise / (levels.length - 1)) * 100) / 100 : null };
}
