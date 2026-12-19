import { useQueries, useQueryClient, type UseQueryResult } from '@tanstack/react-query';
import { useMemo } from 'react';
import { useApi } from '../../api/context';
import { queryKeys } from '../../api/queries';
import type { Condition, Measurement, TakeoffResponse } from '../../api/types';
import { liftBuilding, sheetWeights, type BuildingLift } from './liftBuilding';
import type { Level } from './types';

export type BuildingTotal = { value: number | null; complete: boolean };

export type Building = {
  /** `null` while a sheet of the levels is loading, or without levels. */
  lift: BuildingLift | null;
  /** The takeoff of every sheet used by a level, by page id, once loaded. */
  takeoffs: Record<string, TakeoffResponse | undefined>;
  isLoading: boolean;
  error: unknown;
  refetch: () => void;
};

/**
 * The backend total of one quantity of the partida over the building: each sheet counts as `sheetWeights` says.
 * `null` when any sheet of the building did not measure it (never a partial sum shown as complete).
 */
export function buildingTotal(conditionId: string, qkey: string, levels: Level[], takeoffs: Record<string, { measurements: Measurement[] } | undefined>): number | null {
  let sum = 0;
  let found = false;
  for (const [pageId, weight] of sheetWeights(levels)) {
    const measurement = takeoffs[pageId]?.measurements.find((m) => m.condition_id === conditionId && m.qkey === qkey);
    if (!measurement) continue;
    if (measurement.value === null) return null;
    sum += measurement.value * weight;
    found = true;
  }
  return found ? sum : null;
}

/** The data, the loading and the first error of the takeoffs, kept equal between renders while nothing changes. */
function combineSheets(results: UseQueryResult<TakeoffResponse>[]) {
  return {
    data: results.map((result) => result.data),
    loading: results.some((result) => result.isPending && result.fetchStatus !== 'idle'),
    error: results.find((result) => result.isError)?.error ?? null,
  };
}

/** The takeoff of every sheet used by the levels, lifted as one building. Same query keys as the editor. */
export function useBuilding(levels: Level[], conditions: Condition[] | undefined, enabled: boolean): Building {
  const api = useApi();
  const pageIds = useMemo(() => [...new Set(levels.map((level) => level.pageId))], [levels]);
  const queryClient = useQueryClient();
  const sheets = useQueries({
    queries: pageIds.map((pageId) => ({
      queryKey: queryKeys.takeoff(pageId),
      queryFn: () => api.getTakeoff(pageId),
      enabled,
      refetchOnMount: 'always' as const,
    })),
    combine: combineSheets,
  });

  const takeoffs = useMemo(
    () => Object.fromEntries(pageIds.map((pageId, index) => [pageId, sheets.data[index]])) as Record<string, TakeoffResponse | undefined>,
    [pageIds, sheets.data],
  );
  const loading = enabled && sheets.loading;
  const lift = useMemo(
    () => (enabled && !loading && conditions && levels.length > 0 ? liftBuilding(levels, takeoffs, conditions) : null),
    [enabled, loading, conditions, levels, takeoffs],
  );

  return {
    lift,
    takeoffs,
    isLoading: loading,
    error: sheets.error,
    refetch: () => {
      for (const pageId of pageIds) void queryClient.refetchQueries({ queryKey: queryKeys.takeoff(pageId), type: 'all' });
    },
  };
}

/** The backend measurements of the building, one per quantity of each partida, as the screen reads those of one sheet. */
export function buildingMeasurements(conditions: Condition[], levels: Level[], takeoffs: Record<string, { measurements: Measurement[] } | undefined>): Measurement[] {
  return conditions.flatMap((condition) =>
    condition.quantities.map((spec) => {
      const qkey = `${spec.type}.${spec.uom}`;
      return { condition_id: condition.id, qkey, value: buildingTotal(condition.id, qkey, levels, takeoffs), reason: null, warnings: [] };
    }),
  );
}
