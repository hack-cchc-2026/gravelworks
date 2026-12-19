import { useCallback, useMemo, useSyncExternalStore } from 'react';
import { createKeyedStore, isRecord, parseJson, type KeyedStore } from '../presupuesto/stores';
import { RANGOS_POR_OMISION, type Rangos } from './types';

/**
 * What a person decided in the review of one project (`gw:revision:<projectId>`): the ranges they accept, the
 * assumptions they discarded or already know, and which assumption became which consulta of Pendientes. The findings
 * themselves are never saved: they are rebuilt every time from what the modules hold.
 */
export type RevisionState = {
  rangos: Rangos;
  /** Ids of the assumptions the person discarded. */
  descartados: readonly string[];
  /** Assumption id to the id of the consulta that asks it in Pendientes. */
  preguntados: Readonly<Record<string, string>>;
  /** Ids the person already knew the answer to. */
  resueltos: readonly string[];
  /** What the person wrote for an assumption that has no field in the app to hold it. */
  notas: Readonly<Record<string, string>>;
};

export const EMPTY_REVISION: RevisionState = { rangos: RANGOS_POR_OMISION, descartados: [], preguntados: {}, resueltos: [], notas: {} };

const amount = (value: unknown, fallback: number): number => (typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 100 ? value : fallback);

function range(value: unknown, fallback: { min: number; max: number }): { min: number; max: number } {
  if (!isRecord(value)) return fallback;
  const min = amount(value.min, fallback.min);
  const max = amount(value.max, fallback.max);
  return min <= max ? { min, max } : fallback;
}

const strings = (value: unknown): string[] => (Array.isArray(value) ? [...new Set(value.filter((item): item is string => typeof item === 'string' && item !== ''))] : []);

function textMap(value: unknown): Record<string, string> {
  const clean: Record<string, string> = {};
  if (isRecord(value)) for (const [key, text] of Object.entries(value)) if (typeof text === 'string') clean[key] = text;
  return clean;
}

export function readRevision(raw: string | null): RevisionState {
  const data = parseJson(raw);
  if (!isRecord(data)) return EMPTY_REVISION;
  const rangos = isRecord(data.rangos) ? data.rangos : {};
  return {
    rangos: {
      gg: range(rangos.gg, RANGOS_POR_OMISION.gg),
      utilidades: range(rangos.utilidades, RANGOS_POR_OMISION.utilidades),
      apu: amount(rangos.apu, RANGOS_POR_OMISION.apu),
    },
    descartados: strings(data.descartados),
    preguntados: textMap(data.preguntados),
    resueltos: strings(data.resueltos),
    notas: textMap(data.notas),
  };
}

let store: KeyedStore<RevisionState> | null = null;
const getStore = () => (store ??= createKeyedStore('gw:revision', readRevision, (state) => state));

/** For tests: a store over another storage, or `null` to go back to the default one. */
export function setRevisionStore(next: KeyedStore<RevisionState> | null): void {
  store = next;
}

export type UseRevisionState = RevisionState & {
  setRangos: (rangos: Rangos) => void;
  descartar: (id: string) => void;
  restaurar: (id: string) => void;
  /** The assumption became this consulta of Pendientes. */
  preguntar: (id: string, consultaId: string) => void;
  /** The person already knows it; `nota` is what they wrote when there is no field in the app for it. */
  resolver: (id: string, nota?: string) => void;
};

export function useRevisionState(projectId: string): UseRevisionState {
  const keyed = getStore();
  const subscribe = useCallback((listener: () => void) => keyed.subscribe(projectId, listener), [keyed, projectId]);
  const state = useSyncExternalStore(
    subscribe,
    () => keyed.get(projectId),
    () => EMPTY_REVISION,
  );
  return useMemo(() => {
    const change = (patch: (current: RevisionState) => RevisionState) => keyed.set(projectId, patch(keyed.get(projectId)));
    return {
      ...state,
      setRangos: (rangos) => change((current) => ({ ...current, rangos })),
      descartar: (id) => change((current) => ({ ...current, descartados: [...new Set([...current.descartados, id])] })),
      restaurar: (id) => change((current) => ({ ...current, descartados: current.descartados.filter((other) => other !== id) })),
      preguntar: (id, consultaId) => change((current) => ({ ...current, preguntados: { ...current.preguntados, [id]: consultaId } })),
      resolver: (id, nota) =>
        change((current) => ({
          ...current,
          resueltos: [...new Set([...current.resueltos, id])],
          notas: nota ? { ...current.notas, [id]: nota } : current.notas,
        })),
    };
  }, [state, keyed, projectId]);
}
