import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useApi } from '../api/context';
import { queryKeys } from '../api/queries';
import type { Condition, Measurement, Page } from '../api/types';
import { closeLift } from './closure';
import { liftSheet, type Lift } from './geometry';

// Same keys as the editor, so what a person measures there is what this screen asks for next. These queries always
// ask again when the screen opens (the 15 s of freshness would hide a measure taken a moment ago).
const ALWAYS = { refetchOnMount: 'always' as const };

/** Search parameter with the sheet shown, as `paths.vista3d(projectId, pageId)` writes it. */
const SHEET_PARAM = 'hoja';

const bySortIndex =(conditions: Condition[]) => [...conditions].sort((a, b) => a.sort_index - b.sort_index);
const byNumber = (pages: Page[]) => pages.filter((page) => page.status === 'ready').sort((a, b) => a.page_number - b.page_number);

export type Vista3D = {
  /** Sheets that can be measured (ready), in order. */
  pages: Page[];
  conditions: Condition[];
  /** The sheet being shown. */
  page: Page | null;
  selectPage: (pageId: string) => void;
  /** What the backend measured on the sheet; the screen shows these totals, it never computes them. */
  measurements: Measurement[];
  /** `null` while the sheet is loading. */
  lift: Lift | null;
  /** How many shapes the sheet has, lifted or not. */
  shapeCount: number;
  isLoading: boolean;
  error: unknown;
  refetch: () => void;
};

/** Data of the 3D view: the sheets of the project, its partidas and the takeoff of the chosen sheet, lifted into solids. */
export function useVista3D(projectId: string): Vista3D {
  const api = useApi();
  // The sheet lives in the URL (?hoja=), so the editor can open the view on its sheet and a reload keeps it.
  const [params, setParams] = useSearchParams();
  const chosen = params.get(SHEET_PARAM);
  const setChosen = (pageId: string) =>
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        next.set(SHEET_PARAM, pageId);
        return next;
      },
      { replace: true },
    );

  const pages = useQuery({
    queryKey: queryKeys.pages(projectId),
    queryFn: () => api.listPages(projectId),
    select: byNumber,
    ...ALWAYS,
  });
  const conditions = useQuery({
    queryKey: queryKeys.conditions(projectId),
    queryFn: () => api.listConditions(projectId),
    select: bySortIndex,
    ...ALWAYS,
  });

  const sheets = pages.data ?? [];
  const pageId = sheets.find((sheet) => sheet.id === chosen)?.id ?? sheets[0]?.id ?? '';
  const takeoff = useQuery({
    queryKey: queryKeys.takeoff(pageId),
    queryFn: () => api.getTakeoff(pageId),
    enabled: pageId !== '',
    ...ALWAYS,
  });

  const lift = useMemo(
    () => (takeoff.data && conditions.data ? closeLift(liftSheet(takeoff.data.page, takeoff.data.shapes, conditions.data), conditions.data) : null),
    [takeoff.data, conditions.data],
  );

  const everyQuery = [pages, conditions, takeoff];
  const error = everyQuery.find((query) => query.isError)?.error ?? null;
  const noSheets = pages.isSuccess && sheets.length === 0;

  return {
    pages: sheets,
    conditions: conditions.data ?? [],
    page: sheets.find((sheet) => sheet.id === pageId) ?? null,
    selectPage: setChosen,
    measurements: takeoff.data?.measurements ?? [],
    lift,
    shapeCount: takeoff.data?.shapes.length ?? 0,
    isLoading: !error && !noSheets && (pages.isPending || conditions.isPending || (pageId !== '' && takeoff.isPending)),
    error,
    refetch: () => {
      for (const query of everyQuery) if (query.isError) void query.refetch();
    },
  };
}
