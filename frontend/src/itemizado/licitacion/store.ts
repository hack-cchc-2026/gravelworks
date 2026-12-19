import { useCallback, useMemo, useSyncExternalStore } from 'react';
import type { TenderRow } from './columns';
import type { TenderLink, TenderState } from './compute';

/**
 * Where the licitación of a project lives. The backend does not keep it yet, so the app uses
 * `localStorage`; when the API has it, only a new implementation of this interface is needed.
 */
export interface LicitacionStore {
  /** `null` when no itemizado has been loaded for the project. */
  get(projectId: string): TenderState | null;
  /** `null` removes the licitación. */
  set(projectId: string, state: TenderState | null): void;
  subscribe(projectId: string, listener: () => void): () => void;
}

const storageKey = (projectId: string) => `gw:licitacion:${projectId}`;

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const isStrings = (value: unknown): value is string[] => Array.isArray(value) && value.every((item) => typeof item === 'string');

function readRow(value: unknown): TenderRow | null {
  if (!isRecord(value)) return null;
  const { id, cells, title, item, description, unit, reference } = value;
  if (typeof id !== 'string' || !isStrings(cells) || typeof title !== 'boolean') return null;
  if (typeof item !== 'string' || typeof description !== 'string' || typeof unit !== 'string') return null;
  if (reference !== null && !(typeof reference === 'number' && Number.isFinite(reference))) return null;
  return { id, cells, title, item, description, unit, reference };
}

function readLink(value: unknown): TenderLink | null {
  if (!isRecord(value)) return null;
  if (value.kind === 'row' && typeof value.key === 'string') return value.auto === true ? { kind: 'row', key: value.key, auto: true } : { kind: 'row', key: value.key };
  if (value.kind === 'manual' && value.value === null) return { kind: 'manual', value: null };
  if (value.kind === 'manual' && typeof value.value === 'number' && Number.isFinite(value.value) && value.value >= 0) return { kind: 'manual', value: value.value };
  return null;
}

/** What was saved, or `null` when it is missing or damaged: a bad copy is better dropped than half used. */
export function readState(raw: string | null): TenderState | null {
  if (!raw) return null;
  try {
    const data: unknown = JSON.parse(raw);
    if (!isRecord(data) || !isStrings(data.headers) || !Array.isArray(data.rows)) return null;
    const rows: TenderRow[] = [];
    for (const value of data.rows) {
      const row = readRow(value);
      if (!row) return null;
      rows.push(row);
    }
    const links: Record<string, TenderLink> = {};
    if (isRecord(data.links)) {
      for (const [id, value] of Object.entries(data.links)) {
        const link = readLink(value);
        if (link) links[id] = link;
      }
    }
    const manualPrices: Record<string, number> = {};
    if (isRecord(data.manualPrices)) {
      for (const [id, value] of Object.entries(data.manualPrices)) {
        if (typeof value === 'number' && Number.isFinite(value) && value >= 0) manualPrices[id] = value;
      }
    }
    return { headers: data.headers, rows, links, manualPrices };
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

/** The licitación in `localStorage` under `gw:licitacion:<projectId>`. If the browser refuses to save, it lives until the page closes. */
export function createLocalStorageLicitacionStore(storage: Storage | null = safeLocalStorage()): LicitacionStore {
  const listeners = new Map<string, Set<() => void>>();
  // Kept in memory too, so `get` returns the same object until something changes (needed by `useSyncExternalStore`).
  const cache = new Map<string, { raw: string | null; state: TenderState | null }>();
  const memoryOnly = new Set<string>();

  function load(projectId: string): TenderState | null {
    const kept = cache.get(projectId);
    if (kept && memoryOnly.has(projectId)) return kept.state;
    let raw: string | null = null;
    try {
      raw = storage?.getItem(storageKey(projectId)) ?? null;
    } catch {
      raw = kept?.raw ?? null;
    }
    if (kept && kept.raw === raw) return kept.state;
    const state = readState(raw);
    cache.set(projectId, { raw, state });
    return state;
  }

  return {
    get: load,
    set(projectId, state) {
      const raw = state === null ? null : JSON.stringify(state);
      cache.set(projectId, { raw, state });
      if (!storage) memoryOnly.add(projectId);
      try {
        if (raw === null) storage?.removeItem(storageKey(projectId));
        else storage?.setItem(storageKey(projectId), raw);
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

let activeStore: LicitacionStore | null = null;

export function getLicitacionStore(): LicitacionStore {
  activeStore ??= createLocalStorageLicitacionStore();
  return activeStore;
}

/** For tests: use another store, or `null` to go back to the default one. */
export function setLicitacionStore(store: LicitacionStore | null): void {
  activeStore = store;
}

export type UseLicitacion = {
  state: TenderState | null;
  /** Replaces the whole licitación (a new itemizado) or removes it with `null`. */
  replace: (state: TenderState | null) => void;
  setLink: (rowId: string, link: TenderLink | null) => void;
  setManualPrice: (rowId: string, price: number | null) => void;
};

/** The licitación of a project, kept in step with the store. */
export function useLicitacion(projectId: string): UseLicitacion {
  const store = getLicitacionStore();
  const subscribe = useCallback((listener: () => void) => store.subscribe(projectId, listener), [store, projectId]);
  const state = useSyncExternalStore(
    subscribe,
    () => store.get(projectId),
    () => null,
  );
  return useMemo(
    () => ({
      state,
      replace: (next) => store.set(projectId, next),
      setLink(rowId, link) {
        const current = store.get(projectId);
        if (!current) return;
        const links = { ...current.links };
        if (link === null) delete links[rowId];
        else links[rowId] = link;
        store.set(projectId, { ...current, links });
      },
      setManualPrice(rowId, price) {
        const current = store.get(projectId);
        if (!current) return;
        const manualPrices = { ...current.manualPrices };
        if (price === null) delete manualPrices[rowId];
        else manualPrices[rowId] = price;
        store.set(projectId, { ...current, manualPrices });
      },
    }),
    [state, store, projectId],
  );
}
