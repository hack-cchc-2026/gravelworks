import { useCallback, useMemo, useSyncExternalStore } from 'react';

/** Ids of the sheets a newer revision replaced. They stay in the project but no longer add to the totals. */
export type SupersededList = readonly string[];

const EMPTY: SupersededList = [];

/**
 * Where the replaced sheets live. The backend does not keep them yet, so the app uses `localStorage`;
 * when the API has them, only a new implementation of this interface is needed.
 */
export interface SupersededStore {
  get(projectId: string): SupersededList;
  set(projectId: string, pageId: string, superseded: boolean): void;
  /** Calls `listener` after every change to the project, also from another tab. Returns how to stop. */
  subscribe(projectId: string, listener: () => void): () => void;
}

const storageKey = (projectId: string) => `gw:versiones:${projectId}`;

function readList(raw: string | null): SupersededList {
  if (!raw) return EMPTY;
  try {
    const data: unknown = JSON.parse(raw);
    const ids = typeof data === 'object' && data !== null ? (data as { superseded?: unknown }).superseded : null;
    if (!Array.isArray(ids)) return EMPTY;
    const clean = [...new Set(ids.filter((id): id is string => typeof id === 'string' && id !== ''))];
    return clean.length === 0 ? EMPTY : clean;
  } catch {
    return EMPTY;
  }
}

function safeLocalStorage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

/** Replaced sheets in `localStorage` under `gw:versiones:<projectId>`. If the browser refuses to save, the change lives until the page closes. */
export function createLocalStorageSupersededStore(storage: Storage | null = safeLocalStorage()): SupersededStore {
  const listeners = new Map<string, Set<() => void>>();
  // Kept in memory too, so `get` returns the same array until something changes (needed by `useSyncExternalStore`).
  const cache = new Map<string, { raw: string | null; list: SupersededList }>();
  // Projects whose last save failed: the in-memory copy is the truth.
  const memoryOnly = new Set<string>();

  function load(projectId: string): SupersededList {
    const kept = cache.get(projectId);
    if (kept && memoryOnly.has(projectId)) return kept.list;
    let raw: string | null = null;
    try {
      raw = storage?.getItem(storageKey(projectId)) ?? null;
    } catch {
      raw = kept?.raw ?? null;
    }
    if (kept && kept.raw === raw) return kept.list;
    const list = readList(raw);
    cache.set(projectId, { raw, list });
    return list;
  }

  function save(projectId: string, list: SupersededList) {
    const raw = JSON.stringify({ superseded: list });
    cache.set(projectId, { raw, list });
    try {
      storage?.setItem(storageKey(projectId), raw);
      memoryOnly.delete(projectId);
    } catch {
      memoryOnly.add(projectId);
    }
    listeners.get(projectId)?.forEach((listener) => listener());
  }

  return {
    get: load,
    set(projectId, pageId, superseded) {
      const current = load(projectId);
      const has = current.includes(pageId);
      if (has === superseded) return;
      save(projectId, superseded ? [...current, pageId] : current.filter((id) => id !== pageId));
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

let activeStore: SupersededStore | null = null;

export function getSupersededStore(): SupersededStore {
  activeStore ??= createLocalStorageSupersededStore();
  return activeStore;
}

/** For tests: use another store, or `null` to go back to the default one. */
export function setSupersededStore(store: SupersededStore | null): void {
  activeStore = store;
}

export type UseSupersededPages = {
  /** Ids of the replaced sheets of the project. Same array until something changes. */
  ids: SupersededList;
  isSuperseded: (pageId: string) => boolean;
  setSuperseded: (pageId: string, superseded: boolean) => void;
};

/** The sheets of a project that a newer revision replaced, kept in step with the store. */
export function useSupersededPages(projectId: string): UseSupersededPages {
  const store = getSupersededStore();
  const subscribe = useCallback((listener: () => void) => store.subscribe(projectId, listener), [store, projectId]);
  const ids = useSyncExternalStore(
    subscribe,
    () => store.get(projectId),
    () => EMPTY,
  );
  return useMemo(
    () => ({
      ids,
      isSuperseded: (pageId) => ids.includes(pageId),
      setSuperseded: (pageId, superseded) => store.set(projectId, pageId, superseded),
    }),
    [ids, store, projectId],
  );
}
