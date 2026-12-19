import { useCallback, useMemo, useSyncExternalStore } from 'react';

/** Units a material can be counted in. Metric first; what a supplier sells by. */
export const MATERIAL_UNITS = ['m³', 'm²', 'm', 'kg', 't', 'un', 'L', 'saco', 'gl'] as const;
export type MaterialUnit = (typeof MATERIAL_UNITS)[number];

export const isMaterialUnit = (value: unknown): value is MaterialUnit =>
  typeof value === 'string' && (MATERIAL_UNITS as readonly string[]).includes(value);

/**
 * One material a condition declares: how much of it goes into one unit of one of the condition's quantities
 * (its base). "Hormigón G25, 1 m³ per m³ of volume"; "Acero A630, 80 kg per m³ of volume".
 */
export type MaterialItem = {
  id: string;
  conditionId: string;
  /** The quantity of the condition it is measured against, as in `QuantityTotal.qkey` ("volume.M3"). */
  qkey: string;
  name: string;
  /** Grade or class ("G25", "A630-420H"). Empty when it has none. */
  grade: string;
  unit: MaterialUnit;
  /** Units of material per unit of the base. `null` until it is written. */
  rate: number | null;
};

/** What is saved for a project: the declared materials and the waste of each material, in percent, by `materialKey`. */
export type MaterialesState = {
  items: readonly MaterialItem[];
  losses: Readonly<Record<string, number>>;
};

export type MaterialPatch = Partial<Pick<MaterialItem, 'qkey' | 'name' | 'grade' | 'unit' | 'rate'>>;

/**
 * Where the materials live. The backend does not keep them yet, so the app uses `createLocalStorageMaterialesStore`;
 * when the API has them, only a new implementation of this interface is needed.
 */
export interface MaterialesStore {
  get(projectId: string): MaterialesState;
  /** Adds an empty material to a condition, against `qkey`. Returns its id. */
  add(projectId: string, conditionId: string, qkey: string, unit: MaterialUnit): string;
  update(projectId: string, id: string, patch: MaterialPatch): void;
  remove(projectId: string, id: string): void;
  /** Waste in percent of one material. `null` removes it (no waste). Must be a finite number of zero or more. */
  setLoss(projectId: string, key: string, value: number | null): void;
  /** Calls `listener` after every change to the project, also from another tab. Returns how to stop. */
  subscribe(projectId: string, listener: () => void): () => void;
}

const EMPTY: MaterialesState = { items: [], losses: {} };

const storageKey = (projectId: string) => `gw:materiales:${projectId}`;

const isRate = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0;

function readItem(raw: unknown): MaterialItem | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const { id, conditionId, qkey, name, grade, unit, rate } = raw as Record<string, unknown>;
  if (typeof id !== 'string' || typeof conditionId !== 'string' || typeof qkey !== 'string') return null;
  return {
    id,
    conditionId,
    qkey,
    name: typeof name === 'string' ? name : '',
    grade: typeof grade === 'string' ? grade : '',
    unit: isMaterialUnit(unit) ? unit : 'un',
    rate: isRate(rate) ? rate : null,
  };
}

export function readMaterialesState(raw: string | null): MaterialesState {
  if (!raw) return EMPTY;
  try {
    const data: unknown = JSON.parse(raw);
    if (typeof data !== 'object' || data === null) return EMPTY;
    const { items, losses } = data as { items?: unknown; losses?: unknown };
    const cleanItems = Array.isArray(items) ? items.map(readItem).filter((item): item is MaterialItem => item !== null) : [];
    const cleanLosses: Record<string, number> = {};
    if (typeof losses === 'object' && losses !== null) {
      for (const [key, value] of Object.entries(losses)) if (isRate(value)) cleanLosses[key] = value;
    }
    return { items: cleanItems, losses: cleanLosses };
  } catch {
    return EMPTY;
  }
}

function newId(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `m-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

/** Materials in `localStorage` under `gw:materiales:<projectId>`. If the browser refuses to save, the change lives until the page closes. */
export function createLocalStorageMaterialesStore(storage: Storage | null = safeLocalStorage()): MaterialesStore {
  const listeners = new Map<string, Set<() => void>>();
  // Kept in memory too, so `get` returns the same object until something changes (needed by `useSyncExternalStore`).
  const cache = new Map<string, { raw: string | null; state: MaterialesState }>();
  // Projects whose last save failed: the browser has an older copy (or none), so the in-memory one is the truth.
  const memoryOnly = new Set<string>();

  function load(projectId: string): MaterialesState {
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
    const state = readMaterialesState(raw);
    cache.set(projectId, { raw, state });
    return state;
  }

  function save(projectId: string, state: MaterialesState) {
    const raw = JSON.stringify(state);
    cache.set(projectId, { raw, state });
    try {
      if (!storage) throw new Error('no storage');
      storage.setItem(storageKey(projectId), raw);
      memoryOnly.delete(projectId);
    } catch {
      // Full or blocked: the in-memory copy still serves this session.
      memoryOnly.add(projectId);
    }
    listeners.get(projectId)?.forEach((listener) => listener());
  }

  return {
    get: load,
    add(projectId, conditionId, qkey, unit) {
      const current = load(projectId);
      const id = newId();
      const item: MaterialItem = { id, conditionId, qkey, name: '', grade: '', unit, rate: null };
      save(projectId, { ...current, items: [...current.items, item] });
      return id;
    },
    update(projectId, id, patch) {
      const current = load(projectId);
      if (!current.items.some((item) => item.id === id)) return;
      if (patch.unit !== undefined && !isMaterialUnit(patch.unit)) return;
      if (patch.rate !== undefined && patch.rate !== null && !isRate(patch.rate)) return;
      const items = current.items.map((item) => (item.id === id ? { ...item, ...patch } : item));
      save(projectId, { ...current, items });
    },
    remove(projectId, id) {
      const current = load(projectId);
      if (!current.items.some((item) => item.id === id)) return;
      save(projectId, { ...current, items: current.items.filter((item) => item.id !== id) });
    },
    setLoss(projectId, key, value) {
      const current = load(projectId);
      const losses = { ...current.losses };
      if (value === null) delete losses[key];
      else if (isRate(value)) losses[key] = value;
      else return;
      save(projectId, { ...current, losses });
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

/** The store the app uses. Swap this one line for the API implementation when the backend keeps materials. */
let activeStore: MaterialesStore | null = null;

export function getMaterialesStore(): MaterialesStore {
  activeStore ??= createLocalStorageMaterialesStore();
  return activeStore;
}

/** For tests: use another store, or `null` to go back to the default one. */
export function setMaterialesStore(store: MaterialesStore | null): void {
  activeStore = store;
}

export type UseMateriales = MaterialesState & {
  add: (conditionId: string, qkey: string, unit: MaterialUnit) => string;
  update: (id: string, patch: MaterialPatch) => void;
  remove: (id: string) => void;
  setLoss: (key: string, value: number | null) => void;
};

/** Materials of a project, kept in step with the store. */
export function useMateriales(projectId: string): UseMateriales {
  const store = getMaterialesStore();
  const subscribe = useCallback((listener: () => void) => store.subscribe(projectId, listener), [store, projectId]);
  const state = useSyncExternalStore(
    subscribe,
    () => store.get(projectId),
    () => EMPTY,
  );
  return useMemo(
    () => ({
      ...state,
      add: (conditionId, qkey, unit) => store.add(projectId, conditionId, qkey, unit),
      update: (id, patch) => store.update(projectId, id, patch),
      remove: (id) => store.remove(projectId, id),
      setLoss: (key, value) => store.setLoss(projectId, key, value),
    }),
    [state, store, projectId],
  );
}
