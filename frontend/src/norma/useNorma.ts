import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { useApi } from '../api/context';
import { queryKeys } from '../api/queries';
import type { Condition, Measurement, Page } from '../api/types';
import { DESTINOS, type Destino } from './rules';

// Same keys as the editor and the 3D view: what a person measured there is what this tab reads. The queries ask
// again when the tab opens, so a measure taken a moment ago is not hidden by the 15 s of freshness.
const ALWAYS = { refetchOnMount: 'always' as const };

const byNumber = (pages: Page[]) => pages.filter((page) => page.status === 'ready').sort((a, b) => a.page_number - b.page_number);

const destinoKey = (projectId: string) => `gw:norma:destino:${projectId}`;

function readDestino(projectId: string): Destino | null {
  try {
    const value = window.localStorage.getItem(destinoKey(projectId));
    return DESTINOS.find((destino) => destino === value) ?? null;
  } catch {
    return null;
  }
}

function saveDestino(projectId: string, destino: Destino | null): void {
  try {
    if (destino === null) window.localStorage.removeItem(destinoKey(projectId));
    else window.localStorage.setItem(destinoKey(projectId), destino);
  } catch {
    // Without storage the choice lasts until the tab closes.
  }
}

export type NormaData = {
  /** Sheets that can be reviewed (ready), in order. */
  pages: Page[];
  page: Page | null;
  selectPage: (pageId: string) => void;
  /** The partidas that have shapes on the sheet: only those say something about it. */
  conditions: Condition[];
  measurements: Measurement[];
  destino: Destino | null;
  setDestino: (destino: Destino | null) => void;
  isLoading: boolean;
  error: unknown;
  refetch: () => void;
};

/** What the «Revisión de norma» tab reads: the sheets of the project, and the partidas and takeoff of the chosen one. */
export function useNorma(projectId: string): NormaData {
  const api = useApi();
  const [chosen, setChosen] = useState<string | null>(null);
  const [destino, setDestinoState] = useState<Destino | null>(() => readDestino(projectId));

  const pages = useQuery({
    queryKey: queryKeys.pages(projectId),
    queryFn: () => api.listPages(projectId),
    select: byNumber,
    ...ALWAYS,
  });
  const conditions = useQuery({
    queryKey: queryKeys.conditions(projectId),
    queryFn: () => api.listConditions(projectId),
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

  const onSheet = useMemo(() => {
    if (!takeoff.data || !conditions.data) return [];
    const used = new Set(takeoff.data.shapes.map((shape) => shape.condition_id));
    return conditions.data.filter((condition) => used.has(condition.id)).sort((a, b) => a.sort_index - b.sort_index);
  }, [takeoff.data, conditions.data]);

  const everyQuery = [pages, conditions, takeoff];
  const error = everyQuery.find((query) => query.isError)?.error ?? null;
  const noSheets = pages.isSuccess && sheets.length === 0;

  return {
    pages: sheets,
    page: sheets.find((sheet) => sheet.id === pageId) ?? null,
    selectPage: setChosen,
    conditions: onSheet,
    measurements: takeoff.data?.measurements ?? [],
    destino,
    setDestino: (next) => {
      setDestinoState(next);
      saveDestino(projectId, next);
    },
    isLoading: !error && !noSheets && (pages.isPending || conditions.isPending || (pageId !== '' && takeoff.isPending)),
    error,
    refetch: () => {
      for (const query of everyQuery) if (query.isError) void query.refetch();
    },
  };
}
