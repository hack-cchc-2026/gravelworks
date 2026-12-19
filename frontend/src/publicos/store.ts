import { useCallback, useMemo, useSyncExternalStore } from 'react';
import { IS_MOCK } from '../api';
import { isCurrency } from '../itemizado/money';
import { isProgress, isStage, newId, type PublicProject } from './model';
import { seedFor } from './seed';

/** Public works in `localStorage`. The backend does not keep them yet; when it does, only a new `PublicosStore` is needed. */
export const STORAGE_KEY = 'gw:publicos';

export interface PublicosStore {
  get(): readonly PublicProject[];
  set(projects: readonly PublicProject[]): void;
  /** Calls `listener` after every change, also from another tab. Returns how to stop. */
  subscribe(listener: () => void): () => void;
}

const EMPTY: readonly PublicProject[] = [];

const str = (value: unknown): string | undefined => (typeof value === 'string' && value.trim() !== '' ? value : undefined);
const amount = (value: unknown): number | undefined => (typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : undefined);
const stage = (value: unknown) => (isStage(value) ? value : undefined);

/** What was saved, keeping only what is valid: a damaged entry is skipped, not shown half-empty. */
export function readProjects(raw: string | null): readonly PublicProject[] {
  if (!raw) return EMPTY;
  try {
    const data: unknown = JSON.parse(raw);
    if (!Array.isArray(data)) return EMPTY;
    const projects: PublicProject[] = [];
    for (const item of data) {
      if (typeof item !== 'object' || item === null) continue;
      const entry = item as Record<string, unknown>;
      const id = str(entry.id);
      const name = str(entry.name);
      if (!id || !name) continue;
      const project: PublicProject = {
        id,
        name,
        organismo: str(entry.organismo),
        region: str(entry.region),
        code: str(entry.code),
        url: str(entry.url),
        tenderStage: stage(entry.tenderStage),
        manualStage: stage(entry.manualStage),
        progress: isProgress(entry.progress) ? entry.progress : undefined,
        updatedAt: str(entry.updatedAt),
        fetchedAt: str(entry.fetchedAt),
        closesAt: str(entry.closesAt),
        awardedAt: str(entry.awardedAt),
        currency: isCurrency(entry.currency) ? entry.currency : undefined,
        estimatedAmount: amount(entry.estimatedAmount),
        awardedAmount: amount(entry.awardedAmount),
        supplier: str(entry.supplier),
      };
      projects.push(Object.fromEntries(Object.entries(project).filter(([, v]) => v !== undefined)) as PublicProject);
    }
    return projects;
  } catch {
    return EMPTY;
  }
}

/**
 * `seed` is saved once, when nothing has ever been saved (the key is absent). A saved empty list is a choice
 * (everything was removed) and is not seeded again. If the browser refuses to save, the change lives until the page closes.
 */
export function createLocalStoragePublicosStore(storage: Storage | null = safeLocalStorage(), seed: readonly PublicProject[] = []): PublicosStore {
  const listeners = new Set<() => void>();
  let cache: { raw: string | null; list: readonly PublicProject[] } | null = null;
  let memoryOnly = false;

  function write(list: readonly PublicProject[]) {
    const raw = JSON.stringify(list);
    cache = { raw, list };
    try {
      storage?.setItem(STORAGE_KEY, raw);
      memoryOnly = false;
    } catch {
      memoryOnly = true;
    }
  }

  function load(): readonly PublicProject[] {
    if (cache && memoryOnly) return cache.list;
    let raw: string | null = null;
    try {
      raw = storage?.getItem(STORAGE_KEY) ?? null;
    } catch {
      raw = cache?.raw ?? null;
    }
    if (raw === null && seed.length > 0 && cache === null) {
      write(seed);
      return cache!.list;
    }
    if (cache && cache.raw === raw) return cache.list;
    cache = { raw, list: readProjects(raw) };
    return cache.list;
  }

  return {
    get: load,
    set(projects) {
      write(projects);
      listeners.forEach((listener) => listener());
    },
    subscribe(listener) {
      listeners.add(listener);
      const onStorage = (event: StorageEvent) => {
        if (event.key === STORAGE_KEY) listener();
      };
      window.addEventListener('storage', onStorage);
      return () => {
        listeners.delete(listener);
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

let activeStore: PublicosStore | null = null;

/** The store the app uses. The example projects are seeded only against the in-memory API (`VITE_API_MOCK=1`). */
export function getPublicosStore(): PublicosStore {
  activeStore ??= createLocalStoragePublicosStore(undefined, seedFor(IS_MOCK));
  return activeStore;
}

/** For tests: use another store, or `null` to go back to the default one. */
export function setPublicosStore(store: PublicosStore | null): void {
  activeStore = store;
}

export type UsePublicos = {
  projects: readonly PublicProject[];
  add: (project: Omit<PublicProject, 'id'>) => PublicProject;
  update: (project: PublicProject) => void;
  remove: (id: string) => void;
};

export function usePublicos(): UsePublicos {
  const store = getPublicosStore();
  const subscribe = useCallback((listener: () => void) => store.subscribe(listener), [store]);
  const projects = useSyncExternalStore(subscribe, () => store.get(), () => EMPTY);
  return useMemo(
    () => ({
      projects,
      add(project) {
        const created = { ...project, id: newId() };
        store.set([created, ...store.get()]);
        return created;
      },
      update(project) {
        store.set(store.get().map((current) => (current.id === project.id ? project : current)));
      },
      remove(id) {
        store.set(store.get().filter((current) => current.id !== id));
      },
    }),
    [projects, store],
  );
}
