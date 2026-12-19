import { useEffect, useState } from 'react';
import { usePages } from '../api/queries';
import { useSupersededPages } from '../comparar/superseded';
import { useLicitacion } from '../itemizado/licitacion/store';
import { usePrices } from '../itemizado/prices';
import { useItemizado } from '../itemizado/useItemizado';
import { todayDay } from './days';
import { buildOverview, type Overview } from './overview';
import { saveSnapshot } from './snapshot';
import { aclaracionesSource } from './sources/aclaraciones';
import { cotizacionesSource } from './sources/cotizaciones';
import { entregablesSource } from './sources/entregables';
import { gestionSource } from './sources/gestion';
import { presupuestoSource } from './sources/presupuesto';

export type UseOverview = {
  /** `null` until the sheets, the partidas and the takeoffs are in. */
  overview: Overview | null;
  isLoading: boolean;
  error: unknown;
  refetch: () => void;
};

/** The summary of a project: what each module counts, read through the module's own hooks and sources. */
export function useOverview(projectId: string): UseOverview {
  const itemizado = useItemizado(projectId);
  const pages = usePages(projectId);
  const { prices, currency } = usePrices(projectId);
  const superseded = useSupersededPages(projectId).ids;
  const { state: licitacion } = useLicitacion(projectId);

  // The modules saved in the browser change in other tabs and in other screens: read them again when the window comes back.
  const [version, setVersion] = useState(0);
  useEffect(() => {
    const bump = () => setVersion((value) => value + 1);
    window.addEventListener('storage', bump);
    window.addEventListener('focus', bump);
    return () => {
      window.removeEventListener('storage', bump);
      window.removeEventListener('focus', bump);
    };
  }, []);

  const error = itemizado.error ?? (pages.isError ? pages.error : null);
  const ready = itemizado.isReady && pages.isSuccess;

  // `version` only forces this to be computed again: the saved modules are read here, at each render.
  void version;
  const overview =
    ready && pages.data
      ? buildOverview({
          projectId,
          today: todayDay(),
          pages: pages.data,
          sheets: itemizado.sheets,
          takeoffs: itemizado.takeoffs,
          conditions: itemizado.conditions,
          rows: itemizado.rows,
          prices,
          currency,
          superseded,
          gestion: gestionSource.read(projectId),
          cotizaciones: cotizacionesSource.read(projectId),
          entregables: entregablesSource.read(projectId),
          aclaraciones: aclaracionesSource.read(projectId),
          presupuesto: presupuestoSource.read(projectId),
          licitacion,
        })
      : null;

  // The list of projects shows these same numbers without asking for them again.
  const snapshot = overview ? JSON.stringify(overview.snapshot) : null;
  useEffect(() => {
    if (snapshot !== null) saveSnapshot(projectId, JSON.parse(snapshot));
  }, [snapshot, projectId]);

  return {
    overview,
    isLoading: !error && !overview,
    error,
    refetch: () => {
      itemizado.refetch();
      if (pages.isError) void pages.refetch();
    },
  };
}
