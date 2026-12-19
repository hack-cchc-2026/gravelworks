import { useQueries, useQuery } from '@tanstack/react-query';
import { useApi } from '../api/context';
import { queryKeys } from '../api/queries';
import type { TakeoffResponse } from '../api/types';
import { detectPendientes, type Pendiente } from './detect';

// Same keys as the editor and the itemizado. They always ask again when the screen opens: what a person fixed
// a moment ago in the editor must not still show here.
const ALWAYS = { refetchOnMount: 'always' as const };

export type PendientesData = {
  pendientes: Pendiente[];
  /** There is at least one sheet in the project. */
  hasSheets: boolean;
  isLoading: boolean;
  error: unknown;
  refetch: () => void;
};

/** What could not be measured in a project: its sheets, partidas, totals and the takeoff of every ready sheet. */
export function usePendientes(projectId: string): PendientesData {
  const api = useApi();
  const conditions = useQuery({ queryKey: queryKeys.conditions(projectId), queryFn: () => api.listConditions(projectId), ...ALWAYS });
  const totals = useQuery({ queryKey: queryKeys.quantities(projectId), queryFn: () => api.listQuantities(projectId), ...ALWAYS });
  const pages = useQuery({ queryKey: queryKeys.pages(projectId), queryFn: () => api.listPages(projectId), ...ALWAYS });
  const readyPages = (pages.data ?? []).filter((page) => page.status === 'ready');
  const takeoffs = useQueries({
    queries: readyPages.map((page) => ({
      queryKey: queryKeys.takeoff(page.id),
      queryFn: () => api.getTakeoff(page.id),
      ...ALWAYS,
    })),
  });

  const everyQuery = [conditions, totals, pages, ...takeoffs];
  const error = everyQuery.find((query) => query.isError)?.error ?? null;
  const isLoading = !error && everyQuery.some((query) => query.isPending);

  const takeoffByPage = new Map<string, TakeoffResponse>();
  readyPages.forEach((page, index) => {
    const data = takeoffs[index]?.data;
    if (data) takeoffByPage.set(page.id, data);
  });

  // Until everything is in, the list is unknown, not empty: the screen shows loading or the error instead.
  const complete = !isLoading && error === null && conditions.isSuccess && totals.isSuccess && pages.isSuccess;
  const pendientes = complete
    ? detectPendientes({ pages: pages.data, conditions: conditions.data, totals: totals.data, takeoffs: takeoffByPage })
    : [];

  return {
    pendientes,
    hasSheets: (pages.data ?? []).length > 0,
    isLoading,
    error,
    refetch: () => {
      for (const query of everyQuery) if (query.isError) void query.refetch();
    },
  };
}
