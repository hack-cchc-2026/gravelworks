import { useCallback, useMemo, useSyncExternalStore } from 'react';
import { isDay } from '../gestion/dates';
import { defaultSeed } from './ejemplo';
import { isEstado } from './model';
import { EMPTY_ENTREGABLES, SOBRES_ENTREGABLE, type Entregable, type EntregablesState, type SobreEntregable } from './types';

/**
 * Where the deliverables of a project live. The backend does not keep them yet, so the app uses
 * `createLocalStorageEntregablesStore`; when the API has them, only a new implementation of this interface is needed.
 */
export interface EntregablesStore {
  get(projectId: string): EntregablesState;
  set(projectId: string, state: EntregablesState): void;
  /** Calls `listener` after every change to the project, also from another tab. Returns how to stop. */
  subscribe(projectId: string, listener: () => void): () => void;
}

const storageKey = (projectId: string) => `gw:entregables:${projectId}`;

const text = (value: unknown): string => (typeof value === 'string' ? value : '');

function readItem(value: unknown): Entregable | null {
  if (typeof value !== 'object' || value === null) return null;
  const item = value as Record<string, unknown>;
  if (typeof item.id !== 'string' || item.id === '') return null;
  const nombre = text(item.nombre).trim();
  if (nombre === '') return null;
  return {
    id: item.id,
    nombre,
    requisito: text(item.requisito),
    fuente: text(item.fuente),
    sobre: SOBRES_ENTREGABLE.includes(item.sobre as SobreEntregable) ? (item.sobre as SobreEntregable) : 'administrativo',
    responsableId: typeof item.responsableId === 'string' ? item.responsableId : null,
    vencimiento: isDay(item.vencimiento) ? item.vencimiento : null,
    estado: isEstado(item.estado) ? item.estado : 'pendiente',
    origen: item.origen === 'simulada' ? 'simulada' : 'manual',
  };
}

/** What was saved, cleaned: anything that does not fit is dropped or put back to a safe value. */
export function readState(raw: string | null): EntregablesState | null {
  if (!raw) return null;
  try {
    const data: unknown = JSON.parse(raw);
    if (typeof data !== 'object' || data === null) return null;
    const { items } = data as { items?: unknown };
    return { items: Array.isArray(items) ? items.map(readItem).filter((item): item is Entregable => item !== null) : [] };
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

/** What the store shows for a project that has nothing saved. `null` means an empty project. */
export type Seed = (projectId: string) => EntregablesState | null;

/**
 * State in `localStorage` under `gw:entregables:<projectId>`. A project with nothing saved shows the `seed`, if there is
 * one, and keeps it as saved the first time the person changes something. If the browser refuses to save, the change
 * lives until the page closes.
 */
export function createLocalStorageEntregablesStore(storage: Storage | null = safeLocalStorage(), seed: Seed | null = null): EntregablesStore {
  const listeners = new Map<string, Set<() => void>>();
  // Kept in memory too, so `get` returns the same object until something changes (needed by `useSyncExternalStore`).
  const cache = new Map<string, { raw: string | null; state: EntregablesState }>();
  // Projects whose last save failed: the browser has an older copy (or none), so the in-memory one is the truth.
  const memoryOnly = new Set<string>();

  function readRaw(projectId: string): string | null {
    try {
      return storage?.getItem(storageKey(projectId)) ?? null;
    } catch {
      return cache.get(projectId)?.raw ?? null;
    }
  }

  function load(projectId: string): EntregablesState {
    const kept = cache.get(projectId);
    if (kept && memoryOnly.has(projectId)) return kept.state;
    const raw = readRaw(projectId);
    if (kept && kept.raw === raw) return kept.state;
    // Nothing saved yet (not even an empty list): the seed. Saved but unreadable: an empty list.
    const state = readState(raw) ?? (raw === null && seed ? seed(projectId) : null) ?? EMPTY_ENTREGABLES;
    cache.set(projectId, { raw, state });
    return state;
  }

  return {
    get: load,
    set(projectId, state) {
      const raw = JSON.stringify(state);
      cache.set(projectId, { raw, state });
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
let activeStore: EntregablesStore | null = null;

export function getEntregablesStore(): EntregablesStore {
  activeStore ??= createLocalStorageEntregablesStore(safeLocalStorage(), defaultSeed);
  return activeStore;
}

/** For tests: use another store, or `null` to go back to the default one. */
export function setEntregablesStore(store: EntregablesStore | null): void {
  activeStore = store;
}

export type UseEntregables = {
  state: EntregablesState;
  /** Applies a change to the latest saved state, so two quick changes do not overwrite each other. */
  update: (change: (state: EntregablesState) => EntregablesState) => void;
};

/** The deliverables of a project, kept in step with the store. */
export function useEntregables(projectId: string): UseEntregables {
  const store = getEntregablesStore();
  const subscribe = useCallback((listener: () => void) => store.subscribe(projectId, listener), [store, projectId]);
  const state = useSyncExternalStore(
    subscribe,
    () => store.get(projectId),
    () => EMPTY_ENTREGABLES,
  );
  return useMemo(
    () => ({
      state,
      update: (change) => {
        const next = change(store.get(projectId));
        if (next !== store.get(projectId)) store.set(projectId, next);
      },
    }),
    [state, store, projectId],
  );
}
