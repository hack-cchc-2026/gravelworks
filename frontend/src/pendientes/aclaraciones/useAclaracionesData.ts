import { useQuery } from '@tanstack/react-query';
import { useApi } from '../../api/context';
import { queryKeys } from '../../api/queries';

// Same keys as the editor, the itemizado and the rest of Pendientes. They always ask again when the screen opens:
// the "before" of a change must be what the partida measures now, not what it measured a moment ago.
const ALWAYS = { refetchOnMount: 'always' as const };

/** The partidas of a project and their totals: what an aclaración is compared against. */
export function useAclaracionesData(projectId: string) {
  const api = useApi();
  const conditions = useQuery({ queryKey: queryKeys.conditions(projectId), queryFn: () => api.listConditions(projectId), ...ALWAYS });
  const totals = useQuery({ queryKey: queryKeys.quantities(projectId), queryFn: () => api.listQuantities(projectId), ...ALWAYS });
  const error = conditions.isError ? conditions.error : totals.isError ? totals.error : null;
  return {
    conditions: conditions.data ?? [],
    totals: totals.data ?? [],
    ready: conditions.isSuccess && totals.isSuccess,
    isLoading: error === null && (conditions.isPending || totals.isPending),
    error,
    refetch: () => {
      if (conditions.isError) void conditions.refetch();
      if (totals.isError) void totals.refetch();
    },
  };
}
