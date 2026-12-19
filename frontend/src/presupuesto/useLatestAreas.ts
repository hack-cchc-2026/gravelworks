import { useQueries } from '@tanstack/react-query';
import { useApi } from '../api/context';
import { queryKeys } from '../api/queries';
import type { ItemRow } from '../itemizado/rows';
import { roundQuantity } from '../lib/quantities';
import { latestSheets } from './revisions';

/**
 * The area of each row counting only the newest revision of every sheet, so a drawing that was revised is not measured
 * twice. `null` when a sheet is not loaded yet or has no value: the indicator is then not shown rather than guessed.
 * It reads the takeoffs the itemizado already asked for (same query keys).
 */
export function useLatestAreas(rows: readonly ItemRow[]): ReadonlyMap<string, number | null> {
  const api = useApi();
  const picks = rows.map((row) => ({ row, sheets: latestSheets(row.sheets) }));
  const ids = [...new Set(picks.flatMap((pick) => pick.sheets.map((sheet) => sheet.id)))];
  const queries = useQueries({
    queries: ids.map((id) => ({ queryKey: queryKeys.takeoff(id), queryFn: () => api.getTakeoff(id) })),
  });
  const takeoffs = new Map(ids.map((id, index) => [id, queries[index]?.data]));

  const areas = new Map<string, number | null>();
  for (const { row, sheets } of picks) {
    let sum: number | null = sheets.length > 0 ? 0 : null;
    for (const sheet of sheets) {
      const value = takeoffs.get(sheet.id)?.measurements.find((m) => m.condition_id === row.conditionId && m.qkey === row.qkey)?.value;
      sum = sum === null || value === undefined || value === null ? null : sum + value;
    }
    areas.set(row.key, sum === null ? null : roundQuantity(sum, row.uom));
  }
  return areas;
}
