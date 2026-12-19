import { useQueries } from '@tanstack/react-query';
import { useMemo } from 'react';
import { useApi } from '../api/context';
import { queryKeys, usePages } from '../api/queries';
import { useSupersededPages } from '../comparar/superseded';
import { alertasDelProyecto, useAjustes } from '../cotizaciones/condiciones/ajustes';
import { useCotizaciones } from '../cotizaciones/store';
import { useGestion } from '../gestion/store';
import { useLicitacion } from '../itemizado/licitacion/store';
import { usePrices } from '../itemizado/prices';
import { useItemizado } from '../itemizado/useItemizado';
import { useMateriales } from '../materiales/store';
import { useAclaraciones } from '../pendientes/aclaraciones/store';
import { usePendientesState } from '../pendientes/store';
import { useApus, usePresupuestoSettings } from '../presupuesto/stores';
import { readSaved } from '../resumen/sources/source';
import { todayDay } from '../resumen/days';
import { hallazgosDeCruces } from './cruces';
import { buildRevision, type Revision } from './engine';
import type { RevisionInput } from './input';
import { clasificarSupuestos, type Supuestos } from './preguntas';
import { useRevisionState, type UseRevisionState } from './store';
import type { TakeoffResponse } from '../api/types';

export type UseRevision = {
  /** `null` until the sheets, the partidas and the takeoffs are in. */
  revision: Revision | null;
  supuestos: Supuestos | null;
  state: UseRevisionState;
  /** Close of the tender as Gestión has it, or `null`. */
  cierre: string | null;
  isLoading: boolean;
  error: unknown;
  refetch: () => void;
};

/** The review of a project: what the modules hold, read through their own hooks, and what the person decided about it. */
export function useRevision(projectId: string): UseRevision {
  const api = useApi();
  const itemizado = useItemizado(projectId);
  const pages = usePages(projectId);
  const { prices, currency } = usePrices(projectId);
  const { apus } = useApus(projectId);
  const { settings } = usePresupuestoSettings(projectId);
  const superseded = useSupersededPages(projectId).ids;
  const materiales = useMateriales(projectId);
  const cotizaciones = useCotizaciones(projectId);
  const { state: gestion } = useGestion(projectId);
  const { state: licitacion } = useLicitacion(projectId);
  const aclaraciones = useAclaraciones(projectId);
  const pendientes = usePendientesState(projectId);
  const state = useRevisionState(projectId);
  const ajustes = useAjustes(projectId);

  // The sheets a newer revision replaced are not in the itemizado, but the review compares them with the new one.
  const ready = (pages.data ?? []).filter((page) => page.status === 'ready');
  const takeoffQueries = useQueries({
    queries: ready.map((page) => ({ queryKey: queryKeys.takeoff(page.id), queryFn: () => api.getTakeoff(page.id), staleTime: 15_000 })),
  });
  const takeoffStamp = takeoffQueries.map((query) => query.dataUpdatedAt).join(',');
  const readyIds = ready.map((page) => page.id).join(',');
  const takeoffs = useMemo(() => {
    const found = new Map<string, TakeoffResponse>();
    ready.forEach((page, index) => {
      const data = takeoffQueries[index]?.data;
      if (data) found.set(page.id, data);
    });
    return found;
    // `ready` and the queries change identity at every render: their stamps say when the content did.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [takeoffStamp, readyIds]);

  const error = itemizado.error ?? (pages.isError ? pages.error : null) ?? takeoffQueries.find((query) => query.isError)?.error ?? null;
  const loaded = itemizado.isReady && pages.isSuccess && takeoffQueries.every((query) => !query.isPending);

  const input: RevisionInput | null = loaded
    ? {
        projectId,
        today: todayDay(),
        rows: itemizado.rows,
        conditions: itemizado.conditions,
        prices,
        currency,
        apus,
        pages: ready,
        superseded,
        takeoffs,
        materiales: { items: materiales.items, losses: materiales.losses, elements: materiales.elements },
        cotizaciones: { requests: cotizaciones.requests },
        condiciones: alertasDelProyecto(projectId, { requests: cotizaciones.requests }, ajustes, { hoy: todayDay(), preciosItemizado: prices, moneda: currency }),
        gestion,
        presupuesto: { settings, saved: readSaved('gw:presupuesto', projectId) !== null },
        aclaraciones: { items: aclaraciones.items },
        licitacion,
        rangos: state.rangos,
      }
    : null;

  const revision = input ? buildRevision(input, hallazgosDeCruces(projectId)) : null;
  const supuestos = revision ? clasificarSupuestos(revision.supuestos, state, pendientes, aclaraciones.items) : null;

  return {
    revision,
    supuestos,
    state,
    cierre: gestion.fechas.cierre,
    isLoading: !error && !revision,
    error,
    refetch: () => {
      itemizado.refetch();
      if (pages.isError) void pages.refetch();
      for (const query of takeoffQueries) if (query.isError) void query.refetch();
    },
  };
}
