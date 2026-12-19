import { useCallback, useMemo, useSyncExternalStore } from 'react';
import { DIMENSION_COLUMNS, type DimensionColumn } from '../../conditions/catalog';

/** Who wrote the question the mandante answered: the company itself, or another bidder. */
export type Origen = 'propia' | 'otro';

/** What an aclaración changes in a partida: one dimension, or the drawing (the person has to measure again). */
export type Cambio = { kind: 'dimension'; column: DimensionColumn; /** Inches. */ to: number } | { kind: 'revisar' };

/** The quantities of a partida at the moment its change was applied: the "before" that the totals no longer have. */
export type Snapshot = {
  /** ISO date and time. */
  at: string;
  /** The dimension it replaced, in inches. */
  from: number | null;
  rows: { qkey: string; before: number | null; after: number | null }[];
};

/** A partida an aclaración affects. `applied` is set once the change was applied (or, for a note, reviewed). */
export type Enlace = {
  conditionId: string;
  /** The name when it was linked, for when the partida no longer exists. */
  conditionName: string;
  cambio: Cambio;
  applied: Snapshot | null;
};

/** An official answer of the mandante and what it changes. */
export type Aclaracion = {
  id: string;
  /** The number or reference the mandante gave it ("14", "Circular 3"). */
  reference: string;
  /** Day of the answer, `YYYY-MM-DD`. */
  date: string;
  /** The text of the answer, pasted. */
  text: string;
  origin: Origen;
  /** The consulta it answers (an id of the list of Pendientes). Only for `origin: 'propia'`. */
  queryId: string | null;
  /** What the consulta said, kept in case it is no longer in the list. */
  queryLabel: string | null;
  /** The answer left something undefined: the consulta stays open. */
  stillOpen: boolean;
  links: Enlace[];
  /** ISO date and time it was registered. */
  createdAt: string;
};

export type AclaracionesState = { items: readonly Aclaracion[] };

export type NewAclaracion = Omit<Aclaracion, 'id' | 'createdAt'>;

/**
 * Where aclaraciones live. The backend does not keep them yet, so the app uses `createLocalStorageAclaracionesStore`;
 * when the API has them, only a new implementation of this interface is needed.
 */
export interface AclaracionesStore {
  get(projectId: string): AclaracionesState;
  /** Returns the saved one, with its id. */
  add(projectId: string, input: NewAclaracion): Aclaracion;
  remove(projectId: string, id: string): void;
  /** Marks the `index`-th link of an aclaración as applied, with what the quantities were. */
  markApplied(projectId: string, id: string, index: number, snapshot: Snapshot): void;
  /** Calls `listener` after every change to the project, also from another tab. Returns how to stop. */
  subscribe(projectId: string, listener: () => void): () => void;
}

const EMPTY: AclaracionesState = { items: [] };

export const aclaracionesKey = (projectId: string) => `gw:aclaraciones:${projectId}`;

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;
const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const orNull = (value: number | null | undefined): number | null => (isNumber(value) ? value : null);

function readSnapshot(raw: unknown): Snapshot | null {
  if (!isRecord(raw) || typeof raw.at !== 'string' || !Array.isArray(raw.rows)) return null;
  const rows = raw.rows.flatMap((row: unknown) => {
    if (!isRecord(row) || typeof row.qkey !== 'string') return [];
    return [{ qkey: row.qkey, before: orNull(row.before as number | null), after: orNull(row.after as number | null) }];
  });
  return { at: raw.at, from: orNull(raw.from as number | null), rows };
}

function readLink(raw: unknown): Enlace | null {
  if (!isRecord(raw) || typeof raw.conditionId !== 'string' || !isRecord(raw.cambio)) return null;
  const { cambio } = raw;
  let clean: Cambio;
  if (cambio.kind === 'revisar') clean = { kind: 'revisar' };
  else if (cambio.kind === 'dimension' && DIMENSION_COLUMNS.includes(cambio.column as DimensionColumn) && isNumber(cambio.to)) {
    clean = { kind: 'dimension', column: cambio.column as DimensionColumn, to: cambio.to };
  } else return null;
  return {
    conditionId: raw.conditionId,
    conditionName: typeof raw.conditionName === 'string' ? raw.conditionName : '',
    cambio: clean,
    applied: readSnapshot(raw.applied),
  };
}

function readAclaracion(raw: unknown): Aclaracion | null {
  if (!isRecord(raw)) return null;
  const { id, reference, date, text, origin, queryId, queryLabel, stillOpen, links, createdAt } = raw;
  if (typeof id !== 'string' || typeof reference !== 'string' || typeof date !== 'string' || typeof text !== 'string') return null;
  if (origin !== 'propia' && origin !== 'otro') return null;
  return {
    id,
    reference,
    date,
    text,
    origin,
    queryId: typeof queryId === 'string' ? queryId : null,
    queryLabel: typeof queryLabel === 'string' ? queryLabel : null,
    stillOpen: stillOpen === true,
    links: Array.isArray(links) ? links.flatMap((link: unknown) => readLink(link) ?? []) : [],
    createdAt: typeof createdAt === 'string' ? createdAt : '',
  };
}

function readState(raw: string | null): AclaracionesState {
  if (!raw) return EMPTY;
  try {
    const data: unknown = JSON.parse(raw);
    if (!isRecord(data) || !Array.isArray(data.items)) return EMPTY;
    return { items: data.items.flatMap((item: unknown) => readAclaracion(item) ?? []) };
  } catch {
    return EMPTY;
  }
}

/** Aclaraciones in `localStorage` under `gw:aclaraciones:<projectId>`. If the browser refuses to save, the change lives until the page closes. */
export function createLocalStorageAclaracionesStore(storage: Storage | null = safeLocalStorage()): AclaracionesStore {
  const listeners = new Map<string, Set<() => void>>();
  // Kept in memory too, so `get` returns the same object until something changes (needed by `useSyncExternalStore`).
  const cache = new Map<string, { raw: string | null; state: AclaracionesState }>();
  // Projects whose last save failed: the browser has an older copy (or none), so the in-memory one is the truth.
  const memoryOnly = new Set<string>();

  function load(projectId: string): AclaracionesState {
    const kept = cache.get(projectId);
    if (kept && memoryOnly.has(projectId)) return kept.state;
    let raw: string | null = null;
    try {
      raw = storage?.getItem(aclaracionesKey(projectId)) ?? null;
    } catch {
      raw = cache.get(projectId)?.raw ?? null;
    }
    const cached = cache.get(projectId);
    if (cached && cached.raw === raw) return cached.state;
    const state = readState(raw);
    cache.set(projectId, { raw, state });
    return state;
  }

  function save(projectId: string, state: AclaracionesState) {
    const raw = JSON.stringify(state);
    cache.set(projectId, { raw, state });
    try {
      storage?.setItem(aclaracionesKey(projectId), raw);
      memoryOnly.delete(projectId);
    } catch {
      // Full or blocked: the in-memory copy still serves this session.
      memoryOnly.add(projectId);
    }
    listeners.get(projectId)?.forEach((listener) => listener());
  }

  return {
    get: load,
    add(projectId, input) {
      const current = load(projectId);
      const item: Aclaracion = {
        ...input,
        id: `acl:${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
        createdAt: new Date().toISOString(),
      };
      save(projectId, { items: [...current.items, item] });
      return item;
    },
    remove(projectId, id) {
      const current = load(projectId);
      if (!current.items.some((item) => item.id === id)) return;
      save(projectId, { items: current.items.filter((item) => item.id !== id) });
    },
    markApplied(projectId, id, index, snapshot) {
      const current = load(projectId);
      const target = current.items.find((item) => item.id === id);
      if (!target?.links[index]) return;
      const links = target.links.map((link, i) => (i === index ? { ...link, applied: snapshot } : link));
      save(projectId, { items: current.items.map((item) => (item.id === id ? { ...item, links } : item)) });
    },
    subscribe(projectId, listener) {
      let set = listeners.get(projectId);
      if (!set) {
        set = new Set();
        listeners.set(projectId, set);
      }
      set.add(listener);
      const onStorage = (event: StorageEvent) => {
        if (event.key === aclaracionesKey(projectId)) listener();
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

/** The store the app uses. Swap this one line for the API implementation when the backend keeps aclaraciones. */
let activeStore: AclaracionesStore | null = null;

export function getAclaracionesStore(): AclaracionesStore {
  activeStore ??= createLocalStorageAclaracionesStore();
  return activeStore;
}

/** For tests: use another store, or `null` to go back to the default one. */
export function setAclaracionesStore(store: AclaracionesStore | null): void {
  activeStore = store;
}

export type UseAclaraciones = AclaracionesState & {
  add: (input: NewAclaracion) => Aclaracion;
  remove: (id: string) => void;
  markApplied: (id: string, index: number, snapshot: Snapshot) => void;
};

/** Aclaraciones of a project, kept in step with the store. */
export function useAclaraciones(projectId: string): UseAclaraciones {
  const store = getAclaracionesStore();
  const subscribe = useCallback((listener: () => void) => store.subscribe(projectId, listener), [store, projectId]);
  const state = useSyncExternalStore(
    subscribe,
    () => store.get(projectId),
    () => EMPTY,
  );
  return useMemo(
    () => ({
      ...state,
      add: (input) => store.add(projectId, input),
      remove: (id) => store.remove(projectId, id),
      markApplied: (id, index, snapshot) => store.markApplied(projectId, id, index, snapshot),
    }),
    [state, store, projectId],
  );
}
