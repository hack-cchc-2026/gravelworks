import type { ItemRow } from '../itemizado/rows';
import { DISCIPLINES, type DisciplineId } from './disciplines';
import type { SheetLayer } from './resolve';

/**
 * The specialty of a partida: the one of the sheets where it was measured (the most frequent, and the first in the
 * order of `DISCIPLINES` on a tie). `null` when it was measured on no sheet yet.
 */
export function disciplineOfSheets(sheetIds: readonly string[], sheets: ReadonlyMap<string, SheetLayer>): DisciplineId | null {
  const counts = new Map<DisciplineId, number>();
  for (const id of sheetIds) {
    const discipline = sheets.get(id)?.discipline;
    if (discipline) counts.set(discipline, (counts.get(discipline) ?? 0) + 1);
  }
  let best: DisciplineId | null = null;
  for (const discipline of DISCIPLINES) if (counts.has(discipline) && (best === null || (counts.get(discipline) as number) > (counts.get(best) as number))) best = discipline;
  return best;
}

export const disciplineOfRow = (row: Pick<ItemRow, 'sheets'>, sheets: ReadonlyMap<string, SheetLayer>) =>
  disciplineOfSheets(row.sheets.map((sheet) => sheet.id), sheets);

export type DisciplineGroup<T> = { discipline: DisciplineId | null; items: T[] };

/** The items split by specialty, in the order of `DISCIPLINES`; those with none go last. */
export function groupByDiscipline<T>(items: readonly T[], disciplineOf: (item: T) => DisciplineId | null): DisciplineGroup<T>[] {
  const groups = new Map<DisciplineId | null, T[]>();
  for (const item of items) {
    const key = disciplineOf(item);
    groups.set(key, [...(groups.get(key) ?? []), item]);
  }
  return [...DISCIPLINES, null].filter((key) => groups.has(key)).map((key) => ({ discipline: key, items: groups.get(key) as T[] }));
}
