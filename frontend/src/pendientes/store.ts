import { useCallback, useMemo, useSyncExternalStore } from 'react';

/** A question the person wrote. */
export type CustomQuery = { id: string; text: string };

/** What a person changed on the list of one project. The proposed questions are not saved: they are rebuilt every time. */
export type PendientesState = {
  /** Edited text of a detected pending, by its id. An empty text is kept as empty. */
  edits: Readonly<Record<string, string>>;
  /** Ids marked as resolved, detected or own. */
  resolved: readonly string[];
  custom: readonly CustomQuery[];
};

/**
 * Where edits, own queries and resolved marks live. The backend does not keep them yet, so the app uses
 * `createLocalStoragePendientesStore`; when the API has them, only a new implementation of this interface is needed.
 */
export interface PendientesStore {
  get(projectId: string): PendientesState;
  /** Edits the text of a pending. For an own query it changes its text. `null` goes back to the proposed question. */
  setQuestion(projectId: string, id: string, text: string | null): void;
  setResolved(projectId: string, id: string, resolved: boolean): void;
  /** Adds an own query. Returns its id, or `null` when the text is empty. */
  addCustom(projectId: string, text: string): string | null;
  removeCustom(projectId: string, id: string): void;
  /** Calls `listener` after every change to the project, also from another tab. Returns how to stop. */
  subscribe(projectId: string, listener: () => void): () => void;
}

const EMPTY: PendientesState = { edits: {}, resolved: [], custom: [] };

const storageKey = (projectId: string) => `gw:pendientes:${projectId}`;

/** The key of the project in `localStorage`, for whoever seeds the sample. */
export const pendientesKey = storageKey;

const isCustomId = (id: string) => id.startsWith('propia:');

function readState(raw: string | null): PendientesState {
  if (!raw) return EMPTY;
  try {
    const data: unknown = JSON.parse(raw);
    if (typeof data !== 'object' || data === null) return EMPTY;
    const { edits, resolved, custom } = data as { edits?: unknown; resolved?: unknown; custom?: unknown };
    const cleanEdits: Record<string, string> = {};
    if (typeof edits === 'object' && edits !== null) {
      for (const [id, text] of Object.entries(edits)) if (typeof text === 'string') cleanEdits[id] = text;
    }
    const cleanResolved = Array.isArray(resolved) ? resolved.filter((id): id is string => typeof id === 'string') : [];
    const cleanCustom: CustomQuery[] = [];
    if (Array.isArray(custom)) {
      for (const item of custom) {
        const { id, text } = (item ?? {}) as { id?: unknown; text?: unknown };
        if (typeof id === 'string' && typeof text === 'string') cleanCustom.push({ id, text });
      }
    }
    return { edits: cleanEdits, resolved: cleanResolved, custom: cleanCustom };
  } catch {
    return EMPTY;
  }
}

/** State in `localStorage` under `gw:pendientes:<projectId>`. If the browser refuses to save, the change lives until the page closes. */
export function createLocalStoragePendientesStore(storage: Storage | null = safeLocalStorage()): PendientesStore {
  const listeners = new Map<string, Set<() => void>>();
  // Kept in memory too, so `get` returns the same object until something changes (needed by `useSyncExternalStore`).
  const cache = new Map<string, { raw: string | null; state: PendientesState }>();
  // Projects whose last save failed: the browser has an older copy (or none), so the in-memory one is the truth.
  const memoryOnly = new Set<string>();

  function load(projectId: string): PendientesState {
    const kept = cache.get(projectId);
    if (kept && memoryOnly.has(projectId)) return kept.state;
    let raw: string | null = null;
    try {
      raw = storage?.getItem(storageKey(projectId)) ?? null;
    } catch {
      raw = cache.get(projectId)?.raw ?? null;
    }
    const cached = cache.get(projectId);
    if (cached && cached.raw === raw) return cached.state;
    const state = readState(raw);
    cache.set(projectId, { raw, state });
    return state;
  }

  function save(projectId: string, state: PendientesState) {
    const raw = JSON.stringify(state);
    cache.set(projectId, { raw, state });
    try {
      storage?.setItem(storageKey(projectId), raw);
      memoryOnly.delete(projectId);
    } catch {
      // Full or blocked: the in-memory copy still serves this session.
      memoryOnly.add(projectId);
    }
    listeners.get(projectId)?.forEach((listener) => listener());
  }

  return {
    get: load,
    setQuestion(projectId, id, text) {
      const current = load(projectId);
      if (isCustomId(id)) {
        if (text === null) return;
        save(projectId, { ...current, custom: current.custom.map((item) => (item.id === id ? { ...item, text } : item)) });
        return;
      }
      const edits = { ...current.edits };
      if (text === null) delete edits[id];
      else edits[id] = text;
      save(projectId, { ...current, edits });
    },
    setResolved(projectId, id, resolved) {
      const current = load(projectId);
      const has = current.resolved.includes(id);
      if (resolved === has) return;
      save(projectId, { ...current, resolved: resolved ? [...current.resolved, id] : current.resolved.filter((other) => other !== id) });
    },
    addCustom(projectId, text) {
      const clean = text.trim();
      if (clean === '') return null;
      const current = load(projectId);
      const id = `propia:${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
      save(projectId, { ...current, custom: [...current.custom, { id, text: clean }] });
      return id;
    },
    removeCustom(projectId, id) {
      const current = load(projectId);
      if (!current.custom.some((item) => item.id === id)) return;
      save(projectId, {
        ...current,
        custom: current.custom.filter((item) => item.id !== id),
        resolved: current.resolved.filter((other) => other !== id),
      });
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

function safeLocalStorage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

/** The store the app uses. Swap this one line for the API implementation when the backend keeps them. */
let activeStore: PendientesStore | null = null;

export function getPendientesStore(): PendientesStore {
  activeStore ??= createLocalStoragePendientesStore();
  return activeStore;
}

/** For tests: use another store, or `null` to go back to the default one. */
export function setPendientesStore(store: PendientesStore | null): void {
  activeStore = store;
}

export type UsePendientesState = PendientesState & {
  setQuestion: (id: string, text: string | null) => void;
  setResolved: (id: string, resolved: boolean) => void;
  addCustom: (text: string) => string | null;
  removeCustom: (id: string) => void;
};

/** Edits, own queries and resolved marks of a project, kept in step with the store. */
export function usePendientesState(projectId: string): UsePendientesState {
  const store = getPendientesStore();
  const subscribe = useCallback((listener: () => void) => store.subscribe(projectId, listener), [store, projectId]);
  const state = useSyncExternalStore(
    subscribe,
    () => store.get(projectId),
    () => EMPTY,
  );
  return useMemo(
    () => ({
      ...state,
      setQuestion: (id, text) => store.setQuestion(projectId, id, text),
      setResolved: (id, resolved) => store.setResolved(projectId, id, resolved),
      addCustom: (text) => store.addCustom(projectId, text),
      removeCustom: (id) => store.removeCustom(projectId, id),
    }),
    [state, store, projectId],
  );
}
