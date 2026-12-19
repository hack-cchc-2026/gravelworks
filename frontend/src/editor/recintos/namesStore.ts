import { useCallback, useMemo, useSyncExternalStore } from 'react';
import { cleanName } from './recintos';

/**
 * Where the names of the rooms live: a map from the id of an area shape to its name. The API keeps
 * no free field on a shape (its `meta` rejects unknown keys), so the names are in the browser,
 * under `gw:recintos:<pageId>`. When the backend has the field, only a new implementation of
 * `RoomNamesStore` is needed.
 */
export type RoomNames = Readonly<Record<string, string>>;

export interface RoomNamesStore {
  get(pageId: string): RoomNames;
  set(pageId: string, names: RoomNames): void;
  /** Calls `listener` after every change to the sheet, also from another tab. Returns how to stop. */
  subscribe(pageId: string, listener: () => void): () => void;
}

const storageKey = (pageId: string) => `gw:recintos:${pageId}`;
const EMPTY: RoomNames = Object.freeze({});

/** What was saved, cleaned: anything that is not a non-empty name is dropped. A name of a shape that is gone stays (undo can bring it back). */
export function readNames(raw: string | null): RoomNames {
  if (!raw) return EMPTY;
  try {
    const data: unknown = JSON.parse(raw);
    if (typeof data !== 'object' || data === null || Array.isArray(data)) return EMPTY;
    const names: Record<string, string> = {};
    for (const [id, value] of Object.entries(data)) {
      const name = typeof value === 'string' ? cleanName(value) : '';
      if (name) names[id] = name;
    }
    return names;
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

/** Names in `localStorage`. If the browser refuses to save, the change lives until the page closes. */
export function createLocalStorageNamesStore(storage: Storage | null = safeLocalStorage()): RoomNamesStore {
  const listeners = new Map<string, Set<() => void>>();
  // Kept in memory too, so `get` returns the same object until something changes (useSyncExternalStore).
  const cache = new Map<string, { raw: string | null; names: RoomNames }>();
  const memoryOnly = new Set<string>();

  function load(pageId: string): RoomNames {
    const kept = cache.get(pageId);
    if (kept && memoryOnly.has(pageId)) return kept.names;
    let raw: string | null;
    try {
      raw = storage?.getItem(storageKey(pageId)) ?? null;
    } catch {
      raw = kept?.raw ?? null;
    }
    if (kept && kept.raw === raw) return kept.names;
    const names = readNames(raw);
    cache.set(pageId, { raw, names });
    return names;
  }

  return {
    get: load,
    set(pageId, names) {
      const raw = JSON.stringify(names);
      cache.set(pageId, { raw, names });
      try {
        if (Object.keys(names).length === 0) storage?.removeItem(storageKey(pageId));
        else storage?.setItem(storageKey(pageId), raw);
        // Without a storage the memory is all there is.
        if (storage) memoryOnly.delete(pageId);
        else memoryOnly.add(pageId);
      } catch {
        memoryOnly.add(pageId);
      }
      listeners.get(pageId)?.forEach((listener) => listener());
    },
    subscribe(pageId, listener) {
      let set = listeners.get(pageId);
      if (!set) {
        set = new Set();
        listeners.set(pageId, set);
      }
      set.add(listener);
      const onStorage = (event: StorageEvent) => {
        if (event.key === storageKey(pageId)) listener();
      };
      window.addEventListener('storage', onStorage);
      return () => {
        set.delete(listener);
        window.removeEventListener('storage', onStorage);
      };
    },
  };
}

let activeStore: RoomNamesStore | null = null;

export function getRoomNamesStore(): RoomNamesStore {
  activeStore ??= createLocalStorageNamesStore();
  return activeStore;
}

/** For tests: use another store, or `null` to go back to the default one. */
export function setRoomNamesStore(store: RoomNamesStore | null): void {
  activeStore = store;
}

/** `names` with `patch` applied: an empty name removes the entry. */
export function withNames(names: RoomNames, patch: Readonly<Record<string, string>>): RoomNames {
  const next: Record<string, string> = { ...names };
  for (const [id, value] of Object.entries(patch)) {
    const name = cleanName(value);
    if (name) next[id] = name;
    else delete next[id];
  }
  return next;
}

export type UseRoomNames = {
  names: RoomNames;
  /** Names one room; an empty name removes it. */
  rename: (id: string, name: string) => void;
  /** Applies several names at once (Sugerir nombres). */
  setMany: (patch: Readonly<Record<string, string>>) => void;
};

/** The names of the rooms of a sheet, in step with the store. */
export function useRoomNames(pageId: string): UseRoomNames {
  const store = getRoomNamesStore();
  const subscribe = useCallback((listener: () => void) => store.subscribe(pageId, listener), [store, pageId]);
  const names = useSyncExternalStore(
    subscribe,
    () => store.get(pageId),
    () => EMPTY,
  );
  const setMany = useCallback(
    (patch: Readonly<Record<string, string>>) => {
      const next = withNames(store.get(pageId), patch);
      if (JSON.stringify(next) !== JSON.stringify(store.get(pageId))) store.set(pageId, next);
    },
    [store, pageId],
  );
  const rename = useCallback((id: string, name: string) => setMany({ [id]: name }), [setMany]);
  return useMemo(() => ({ names, rename, setMany }), [names, rename, setMany]);
}
