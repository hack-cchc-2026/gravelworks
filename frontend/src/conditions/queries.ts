import { type QueryClient, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useApi } from '../api/context';
import { queryKeys } from '../api/queries';
import type { Condition, ConditionInput, ConditionPatch, Measurement, TakeoffResponse } from '../api/types';
import { useActiveConditionId, useConditionsStore } from './store';

const bySortIndex = (conditions: Condition[]): Condition[] =>
  [...conditions].sort((a, b) => a.sort_index - b.sort_index);

const measurementsOf = (takeoff: TakeoffResponse): Measurement[] => takeoff.measurements;

/** Conditions of the project, by `sort_index`. */
export function useConditions(projectId: string) {
  const api = useApi();
  return useQuery({
    queryKey: queryKeys.conditions(projectId),
    queryFn: () => api.listConditions(projectId),
    select: bySortIndex,
  });
}

/**
 * Quantities of the open sheet. The cache entry is the whole takeoff of the
 * page, shared with the plan viewer; this hook only reads its measurements.
 */
export function usePageMeasurements(pageId: string) {
  const api = useApi();
  return useQuery({
    queryKey: queryKeys.takeoff(pageId),
    queryFn: () => api.getTakeoff(pageId),
    select: measurementsOf,
  });
}

/**
 * The condition armed for measuring, or `null` if there is none or it is not
 * of this project. This is what the drawing tools should read (FE-07).
 */
export function useActiveCondition(projectId: string): Condition | null {
  const activeId = useActiveConditionId();
  const conditions = useConditions(projectId);
  if (!activeId) return null;
  return conditions.data?.find((condition) => condition.id === activeId) ?? null;
}

/**
 * A condition changed: its list, the quantities of every sheet and the project
 * totals are stale. `Measurement` carries no page, so the takeoffs are asked
 * again instead of merging the response of the mutation.
 */
function invalidateAfterChange(queryClient: QueryClient, projectId: string, pageId: string) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: queryKeys.conditions(projectId) }),
    queryClient.invalidateQueries({ queryKey: queryKeys.takeoff(pageId) }),
    // Other sheets of the project that are in the cache hold measurements of this condition too.
    queryClient.invalidateQueries({
      predicate: (query) => query.queryKey[0] === 'pages' && query.queryKey[2] === 'takeoff' && query.queryKey[1] !== pageId,
    }),
    queryClient.invalidateQueries({ queryKey: queryKeys.quantities(projectId) }),
  ]);
}

export function useCreateCondition(projectId: string, pageId: string) {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: ConditionInput) => api.createCondition(projectId, input),
    onSuccess: () => invalidateAfterChange(queryClient, projectId, pageId),
  });
}

export function useUpdateCondition(projectId: string, pageId: string) {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ conditionId, patch }: { conditionId: string; patch: ConditionPatch }) =>
      api.updateCondition(conditionId, patch),
    onSuccess: () => invalidateAfterChange(queryClient, projectId, pageId),
  });
}

export function useDeleteCondition(projectId: string, pageId: string) {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (conditionId: string) => api.deleteCondition(conditionId),
    onSuccess: (_result, conditionId) => {
      const { activeConditionId, setActiveCondition } = useConditionsStore.getState();
      if (activeConditionId === conditionId) setActiveCondition(null);
      return invalidateAfterChange(queryClient, projectId, pageId);
    },
  });
}
