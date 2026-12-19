import { useQueries, useQuery } from '@tanstack/react-query';
import { useApi } from '../api/context';
import { queryKeys } from '../api/queries';
import type { Condition, Page, TakeoffResponse } from '../api/types';
import { totalsOfSheets } from '../comparar/pageTotals';
import { useSupersededPages } from '../comparar/superseded';
import { buildRows, type ItemRow } from './rows';

// Same keys as the editor, so what a person measures there is what this screen asks for next. These queries always
// ask again when the screen opens (the 15 s of freshness would hide a measure taken a moment ago).
const ALWAYS = { refetchOnMount: 'always' as const };

const bySortIndex = (conditions: Condition[]) => [...conditions].sort((a, b) => a.sort_index - b.sort_index);

export type Itemizado = {
  rows: ItemRow[];
  /** What the rows were built from, for the screens that count on the same data (the summary of the project). */
  conditions: Condition[];
  /** Ready sheets that no newer revision replaced, in sheet order. */
  sheets: Page[];
  /** Takeoff of each of those sheets by page id; a sheet still loading is not here. */
  takeoffs: ReadonlyMap<string, TakeoffResponse>;
  /** Every query the rows need answered (the sheets, the partidas, the totals and each takeoff). */
  isReady: boolean;
  isLoading: boolean;
  error: unknown;
  refetch: () => void;
};

/** The rows of the itemizado of a project: conditions, totals and the takeoff of every ready sheet. */
export function useItemizado(projectId: string): Itemizado {
  const api = useApi();
  const conditions = useQuery({
    queryKey: queryKeys.conditions(projectId),
    queryFn: () => api.listConditions(projectId),
    select: bySortIndex,
    ...ALWAYS,
  });
  const totals = useQuery({
    queryKey: queryKeys.quantities(projectId),
    queryFn: () => api.listQuantities(projectId),
    ...ALWAYS,
  });
  const pages = useQuery({
    queryKey: queryKeys.pages(projectId),
    queryFn: () => api.listPages(projectId),
    ...ALWAYS,
  });
  const superseded = useSupersededPages(projectId);
  // A sheet that a newer revision replaced stays in the project but adds nothing to the itemizado.
  const readyPages = (pages.data ?? []).filter((page) => page.status === 'ready' && !superseded.isSuperseded(page.id));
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

  // The backend totals add every sheet. With a sheet left out they would still count it, so they are added again from the rest.
  const leavesSheetsOut = (pages.data ?? []).some((page) => page.status === 'ready' && superseded.isSuperseded(page.id));
  const takeoffsReady = takeoffs.every((query) => query.isSuccess);
  const ready = conditions.isSuccess && totals.isSuccess && pages.isSuccess && (!leavesSheetsOut || takeoffsReady);
  const rows = ready
    ? buildRows({
        conditions: conditions.data,
        totals: leavesSheetsOut ? totalsOfSheets(conditions.data, readyPages, takeoffByPage) : totals.data,
        pages: readyPages,
        takeoffs: takeoffByPage,
      })
    : [];

  return {
    rows,
    conditions: conditions.data ?? [],
    sheets: readyPages,
    takeoffs: takeoffByPage,
    isReady: !error && !isLoading,
    isLoading,
    error,
    refetch: () => {
      for (const query of everyQuery) if (query.isError) void query.refetch();
    },
  };
}
