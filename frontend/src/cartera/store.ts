import { useCallback, useMemo, useSyncExternalStore } from 'react';
import { defaultCarteraSeed } from '../estudios/ejemplo';

/**
 * Where a study stands, from the point of view of the business. A project with nothing chosen is «En estudio».
 * `enviada` is the saved value of «Presentada»: the key stays so what was saved keeps working.
 */
export type Estado = 'estudio' | 'enviada' | 'adjudicada' | 'perdida' | 'desistida';

export const ESTADOS: readonly Estado[] = ['estudio', 'enviada', 'adjudicada', 'perdida', 'desistida'];

export const ESTADO_LABEL: Record<Estado, string> = {
  estudio: 'En estudio',
  enviada: 'Presentada',
  adjudicada: 'Adjudicada',
  perdida: 'Perdida',
  desistida: 'Desistida',
};

export const DEFAULT_ESTADO: Estado = 'estudio';

export const isEstado = (value: unknown): value is Estado => ESTADOS.some((estado) => estado === value);

/** What was chosen for one project. A field that was never set is missing, never an empty string. */
export type ProjectEntry = { estado?: Estado; responsable?: string };

/** The portfolio of the team: the state and the person in charge of each project, and who «Mis tareas» is. */
export type Cartera = {
  projects: Readonly<Record<string, ProjectEntry>>;
  /** Name of the person using this browser. There is no login: it is only a filter of «Mis tareas». */
  me: string | null;
};

const EMPTY: Cartera = { projects: {}, me: null };

const KEY = 'gw:cartera';

/**
 * Where the portfolio lives. The backend does not keep it yet, so the app uses `localStorage`; when the API has it,
 * only a new implementation of this interface is needed.
 */
export interface CarteraStore {
  get(): Cartera;
  setEstado(projectId: string, estado: Estado): void;
  /** `null` or blank removes the person in charge. */
  setResponsable(projectId: string, responsable: string | null): void;
  setMe(name: string | null): void;
  subscribe(listener: () => void): () => void;
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

export function readCartera(raw: string | null): Cartera {
  if (!raw) return EMPTY;
  try {
    const data: unknown = JSON.parse(raw);
    if (!isRecord(data)) return EMPTY;
    const projects: Record<string, ProjectEntry> = {};
    if (isRecord(data.projects)) {
      for (const [id, entry] of Object.entries(data.projects)) {
        if (!isRecord(entry)) continue;
        const clean: ProjectEntry = {};
        if (isEstado(entry.estado)) clean.estado = entry.estado;
        if (typeof entry.responsable === 'string' && entry.responsable.trim() !== '') clean.responsable = entry.responsable.trim();
        if (clean.estado || clean.responsable) projects[id] = clean;
      }
    }
    const me = typeof data.me === 'string' && data.me.trim() !== '' ? data.me.trim() : null;
    return { projects, me };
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

/** The entries a portfolio with nothing saved starts with. */
export type CarteraSeed = Readonly<Record<string, ProjectEntry>>;

/** The portfolio in `localStorage` under `gw:cartera`. If the browser refuses to save, the change lives until the page closes. */
export function createLocalStorageCarteraStore(storage: Storage | null = safeLocalStorage(), seed: CarteraSeed | null = null): CarteraStore {
  const listeners = new Set<() => void>();
  // Kept in memory too, so `get` returns the same object until something changes (needed by `useSyncExternalStore`).
  let cache: { raw: string | null; value: Cartera } | null = null;
  let memoryOnly = false;

  function load(): Cartera {
    if (cache && memoryOnly) return cache.value;
    let raw: string | null = null;
    try {
      raw = storage?.getItem(KEY) ?? null;
    } catch {
      raw = cache?.raw ?? null;
    }
    if (cache && cache.raw === raw) return cache.value;
    // Nothing saved yet: the seed (sample studies of the simulated app). It is kept as saved on the first change.
    cache = { raw, value: raw === null && seed ? { projects: seed, me: null } : readCartera(raw) };
    return cache.value;
  }

  function save(value: Cartera) {
    const raw = JSON.stringify(value);
    cache = { raw, value };
    try {
      storage?.setItem(KEY, raw);
      memoryOnly = false;
    } catch {
      memoryOnly = true;
    }
    listeners.forEach((listener) => listener());
  }

  function changeEntry(projectId: string, change: (entry: ProjectEntry) => ProjectEntry) {
    const current = load();
    const next = change(current.projects[projectId] ?? {});
    const projects = { ...current.projects };
    if (next.estado || next.responsable) projects[projectId] = next;
    else delete projects[projectId];
    save({ ...current, projects });
  }

  return {
    get: load,
    setEstado: (projectId, estado) => changeEntry(projectId, (entry) => ({ ...entry, estado })),
    setResponsable(projectId, responsable) {
      const clean = responsable?.trim() ?? '';
      changeEntry(projectId, ({ responsable: _old, ...rest }) => (clean === '' ? rest : { ...rest, responsable: clean }));
    },
    setMe(name) {
      const clean = name?.trim() ?? '';
      save({ ...load(), me: clean === '' ? null : clean });
    },
    subscribe(listener) {
      listeners.add(listener);
      const onStorage = (event: StorageEvent) => {
        if (event.key === KEY) listener();
      };
      window.addEventListener('storage', onStorage);
      return () => {
        listeners.delete(listener);
        window.removeEventListener('storage', onStorage);
      };
    },
  };
}

let activeStore: CarteraStore | null = null;

export function getCarteraStore(): CarteraStore {
  activeStore ??= createLocalStorageCarteraStore(undefined, defaultCarteraSeed());
  return activeStore;
}

/** For tests: use another store, or `null` to go back to the default one. */
export function setCarteraStore(store: CarteraStore | null): void {
  activeStore = store;
}

export type UseCartera = Cartera & {
  setEstado: (projectId: string, estado: Estado) => void;
  setResponsable: (projectId: string, responsable: string | null) => void;
  setMe: (name: string | null) => void;
};

/** The portfolio, kept in step with the store. */
export function useCartera(): UseCartera {
  const store = getCarteraStore();
  const subscribe = useCallback((listener: () => void) => store.subscribe(listener), [store]);
  const value = useSyncExternalStore(subscribe, () => store.get(), () => EMPTY);
  return useMemo(
    () => ({
      ...value,
      setEstado: (projectId, estado) => store.setEstado(projectId, estado),
      setResponsable: (projectId, responsable) => store.setResponsable(projectId, responsable),
      setMe: (name) => store.setMe(name),
    }),
    [value, store],
  );
}
