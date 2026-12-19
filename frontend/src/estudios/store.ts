import { useCallback, useMemo, useSyncExternalStore } from 'react';
import { isDay, type Day } from '../gestion/dates';
import { defaultSeed } from './ejemplo';
import { type DocumentoPermiso } from './permisos';
import { DEFAULT_TIPO, isTipo, type TipoOSinDefinir } from './tipos';

/**
 * What the team knows about one study besides what the portfolio keeps (its estado, in `cartera/store.ts`): its type,
 * who asked for it, when it closes or expires and, for a permit, the file with the municipality and its documents.
 * A field never set is empty, never `undefined`.
 */
export type Estudio = {
  tipo: TipoOSinDefinir;
  mandante: string;
  /** Closing of a tender, or expiry of a permit. For a tender, the one of Gestión wins when it has it. */
  cierre: Day | null;
  /** Dirección de Obras Municipales or municipality that receives the permit. */
  dom: string;
  numeroIngreso: string;
  fechaIngreso: Day | null;
  /** The permit's own list of documents; `null` is «the template of its type». */
  documentos: DocumentoPermiso[] | null;
  /** Ids of the documents that are ready. */
  hechos: string[];
};

export const EMPTY_ESTUDIO: Estudio = {
  tipo: DEFAULT_TIPO,
  mandante: '',
  cierre: null,
  dom: '',
  numeroIngreso: '',
  fechaIngreso: null,
  documentos: null,
  hechos: [],
};

/** What the store shows for a project with nothing saved; `null` is an empty study. */
export type Seed = (projectId: string) => Estudio | null;

export interface EstudioStore {
  get(projectId: string): Estudio;
  set(projectId: string, estudio: Estudio): void;
  /** Calls `listener` after every change to the project, also from another tab. Returns how to stop. */
  subscribe(projectId: string, listener: () => void): () => void;
}

const storageKey = (projectId: string) => `gw:estudio:${projectId}`;

const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

function readDocumento(value: unknown): DocumentoPermiso | null {
  if (!isRecord(value) || typeof value.id !== 'string' || text(value.nombre) === '') return null;
  return {
    id: value.id,
    nombre: text(value.nombre),
    revisar: value.revisar === true,
  };
}

/** What was saved, cleaned: what does not fit is dropped or put back to a safe value. `null` when there is nothing readable. */
export function readEstudio(raw: string | null): Estudio | null {
  if (!raw) return null;
  try {
    const data: unknown = JSON.parse(raw);
    if (!isRecord(data)) return null;
    const documentos = Array.isArray(data.documentos) ? data.documentos.map(readDocumento).filter((item): item is DocumentoPermiso => item !== null) : null;
    return {
      tipo: isTipo(data.tipo) ? data.tipo : DEFAULT_TIPO,
      mandante: text(data.mandante),
      cierre: isDay(data.cierre) ? data.cierre : null,
      dom: text(data.dom),
      numeroIngreso: text(data.numeroIngreso),
      fechaIngreso: isDay(data.fechaIngreso) ? data.fechaIngreso : null,
      documentos,
      hechos: Array.isArray(data.hechos) ? data.hechos.filter((id): id is string => typeof id === 'string') : [],
    };
  } catch {
    return null;
  }
}

function safeLocalStorage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

/**
 * Studies in `localStorage` under `gw:estudio:<projectId>`. A project with nothing saved shows the `seed`, if there is
 * one, and keeps it as saved the first time the person changes something. If the browser refuses to save, the change
 * lives until the page closes.
 */
export function createLocalStorageEstudioStore(storage: Storage | null = safeLocalStorage(), seed: Seed | null = null): EstudioStore {
  const listeners = new Map<string, Set<() => void>>();
  // Kept in memory too, so `get` returns the same object until something changes (needed by `useSyncExternalStore`).
  const cache = new Map<string, { raw: string | null; estudio: Estudio }>();
  const memoryOnly = new Set<string>();

  function readRaw(projectId: string): string | null {
    try {
      return storage?.getItem(storageKey(projectId)) ?? null;
    } catch {
      return cache.get(projectId)?.raw ?? null;
    }
  }

  function load(projectId: string): Estudio {
    const kept = cache.get(projectId);
    if (kept && memoryOnly.has(projectId)) return kept.estudio;
    const raw = readRaw(projectId);
    if (kept && kept.raw === raw) return kept.estudio;
    const fallback = raw === null && seed ? seed(projectId) : null;
    const estudio = readEstudio(raw) ?? fallback ?? EMPTY_ESTUDIO;
    cache.set(projectId, { raw, estudio });
    return estudio;
  }

  return {
    get: load,
    set(projectId, estudio) {
      const raw = JSON.stringify(estudio);
      cache.set(projectId, { raw, estudio });
      try {
        storage?.setItem(storageKey(projectId), raw);
        memoryOnly.delete(projectId);
      } catch {
        memoryOnly.add(projectId);
      }
      listeners.get(projectId)?.forEach((listener) => listener());
    },
    subscribe(projectId, listener) {
      let set = listeners.get(projectId);
      if (!set) {
        set = new Set();
        listeners.set(projectId, set);
      }
      set.add(listener);
      const onStorage = (event: StorageEvent) => {
        if (event.key === storageKey(projectId)) listener();
      };
      window.addEventListener('storage', onStorage);
      return () => {
        set.delete(listener);
        window.removeEventListener('storage', onStorage);
      };
    },
  };
}

/** The store the app uses. Swap this one line for the API implementation when the backend keeps it. */
let activeStore: EstudioStore | null = null;

export function getEstudioStore(): EstudioStore {
  activeStore ??= createLocalStorageEstudioStore(safeLocalStorage(), defaultSeed);
  return activeStore;
}

/** For tests: use another store, or `null` to go back to the default one. */
export function setEstudioStore(store: EstudioStore | null): void {
  activeStore = store;
}

export type UseEstudio = {
  estudio: Estudio;
  /** Applies a change to the latest saved study, so two quick changes do not overwrite each other. */
  update: (change: (estudio: Estudio) => Estudio) => void;
};

/** The study of a project, kept in step with the store. */
export function useEstudio(projectId: string): UseEstudio {
  const store = getEstudioStore();
  const subscribe = useCallback((listener: () => void) => store.subscribe(projectId, listener), [store, projectId]);
  const estudio = useSyncExternalStore(
    subscribe,
    () => store.get(projectId),
    () => EMPTY_ESTUDIO,
  );
  return useMemo(
    () => ({
      estudio,
      update: (change) => {
        const next = change(store.get(projectId));
        if (next !== store.get(projectId)) store.set(projectId, next);
      },
    }),
    [estudio, store, projectId],
  );
}
