import { useCallback, useMemo, useSyncExternalStore } from 'react';
import { IS_MOCK } from '../api';
import { MOCK_SEED } from '../api/mock';
import { isElement, type ElementKey } from './elements';
import { exampleMateriales } from './example';

/** Units a material can be counted in. Metric first; what a supplier sells by. */
export const MATERIAL_UNITS = ['m³', 'm²', 'm', 'kg', 't', 'un', 'L', 'saco', 'gl'] as const;
export type MaterialUnit = (typeof MATERIAL_UNITS)[number];

/**
 * What specifies a material: a structural one (concrete, steel) by its grade; a finish by brand, model and colour.
 */
export const MATERIAL_KINDS = ['estructural', 'terminacion'] as const;
export type MaterialKind = (typeof MATERIAL_KINDS)[number];

export const MATERIAL_KIND_LABEL: Record<MaterialKind, string> = { estructural: 'Estructural', terminacion: 'Terminación' };

export const isMaterialKind = (value: unknown): value is MaterialKind =>
  typeof value === 'string' && (MATERIAL_KINDS as readonly string[]).includes(value);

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
  kind: MaterialKind;
  /** Grade or class ("G25", "A630-420H"): the specification of a structural material. Empty until written. */
  grade: string;
  /** Brand, model and colour: the specification of a finish. Empty until written. */
  brand: string;
  model: string;
  color: string;
  unit: MaterialUnit;
  /** Units of material per unit of the base. `null` until it is written. */
  rate: number | null;
};

/**
 * What is saved for a project: the declared materials, the waste of each material in percent (by the key of its line
 * in the list) and the element each condition was moved to (a condition not here keeps the one its name says).
 */
export type MaterialesState = {
  items: readonly MaterialItem[];
  /** Quantities estimated by another module (the pre-design of the structure). They are lines of their own, never mixed with the measured ones. */
  estimates: readonly MaterialEstimate[];
  losses: Readonly<Record<string, number>>;
  elements: Readonly<Record<string, ElementKey>>;
};

/**
 * One estimated quantity of a material in one element, from a module that does not measure (Estructura). It is
 * marked as an estimate wherever it shows, and `source` says who wrote it, so that module can replace its own lines.
 */
export type MaterialEstimate = {
  id: string;
  source: string;
  element: ElementKey;
  material: string;
  /** Grade or class ("G25"): what specifies it. */
  grade: string;
  unit: MaterialUnit;
  quantity: number;
};

export type MaterialPatch = Partial<Pick<MaterialItem, 'qkey' | 'name' | 'kind' | 'grade' | 'brand' | 'model' | 'color' | 'unit' | 'rate'>>;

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
  /** Replaces every estimate written by `source` with `estimates` (their `source` is set to it). The measured materials are not touched. */
  setEstimates(projectId: string, source: string, estimates: readonly Omit<MaterialEstimate, 'source'>[]): void;
  /** Moves a condition to an element. `null` goes back to the one its name says. */
  setElement(projectId: string, conditionId: string, element: ElementKey | null): void;
  /** Calls `listener` after every change to the project, also from another tab. Returns how to stop. */
  subscribe(projectId: string, listener: () => void): () => void;
}

const EMPTY: MaterialesState = { items: [], estimates: [], losses: {}, elements: {} };

const storageKey = (projectId: string) => `gw:materiales:${projectId}`;

const isRate = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0;

function readItem(raw: unknown): MaterialItem | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const { id, conditionId, qkey, name, kind, grade, brand, model, color, unit, rate } = raw as Record<string, unknown>;
  const text = (value: unknown) => (typeof value === 'string' ? value : '');
  if (typeof id !== 'string' || typeof conditionId !== 'string' || typeof qkey !== 'string') return null;
  return {
    id,
    conditionId,
    qkey,
    name: text(name),
    kind: isMaterialKind(kind) ? kind : 'estructural',
    grade: text(grade),
    brand: text(brand),
    model: text(model),
    color: text(color),
    unit: isMaterialUnit(unit) ? unit : 'un',
    rate: isRate(rate) ? rate : null,
  };
}

function readEstimate(raw: unknown): MaterialEstimate | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const { id, source, element, material, grade, unit, quantity } = raw as Record<string, unknown>;
  if (typeof id !== 'string' || typeof source !== 'string' || typeof material !== 'string' || !isElement(element) || !isMaterialUnit(unit) || !isRate(quantity)) return null;
  return { id, source, element, material, grade: typeof grade === 'string' ? grade : '', unit, quantity };
}

export function readMaterialesState(raw: string | null): MaterialesState {
  if (!raw) return EMPTY;
  try {
    const data: unknown = JSON.parse(raw);
    if (typeof data !== 'object' || data === null) return EMPTY;
    const { items, estimates, losses, elements } = data as { items?: unknown; estimates?: unknown; losses?: unknown; elements?: unknown };
    const cleanItems = Array.isArray(items) ? items.map(readItem).filter((item): item is MaterialItem => item !== null) : [];
    const cleanLosses: Record<string, number> = {};
    if (typeof losses === 'object' && losses !== null) {
      for (const [key, value] of Object.entries(losses)) if (isRate(value)) cleanLosses[key] = value;
    }
    const cleanElements: Record<string, ElementKey> = {};
    if (typeof elements === 'object' && elements !== null) {
      for (const [key, value] of Object.entries(elements)) if (isElement(value)) cleanElements[key] = value;
    }
    const cleanEstimates = Array.isArray(estimates) ? estimates.map(readEstimate).filter((estimate): estimate is MaterialEstimate => estimate !== null) : [];
    return { items: cleanItems, estimates: cleanEstimates, losses: cleanLosses, elements: cleanElements };
  } catch {
    return EMPTY;
  }
}

function newId(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `m-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

/** Materials in `localStorage` under `gw:materiales:<projectId>`. If the browser refuses to save, the change lives until the page closes. */
export type MaterialesStoreOptions = {
  /** What a project shows while nothing was ever saved for it (the sample building of the simulated app). `null` is nothing. */
  seed?: (projectId: string) => MaterialesState | null;
};

export function createLocalStorageMaterialesStore(storage: Storage | null = safeLocalStorage(), options: MaterialesStoreOptions = {}): MaterialesStore {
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
    const state = raw === null ? (options.seed?.(projectId) ?? EMPTY) : readMaterialesState(raw);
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
      const item: MaterialItem = { id, conditionId, qkey, name: '', kind: 'estructural', grade: '', brand: '', model: '', color: '', unit, rate: null };
      save(projectId, { ...current, items: [...current.items, item] });
      return id;
    },
    update(projectId, id, patch) {
      const current = load(projectId);
      if (!current.items.some((item) => item.id === id)) return;
      if (patch.unit !== undefined && !isMaterialUnit(patch.unit)) return;
      if (patch.kind !== undefined && !isMaterialKind(patch.kind)) return;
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
    setEstimates(projectId, source, estimates) {
      const current = load(projectId);
      const kept = current.estimates.filter((estimate) => estimate.source !== source);
      const added = estimates.filter((estimate) => isElement(estimate.element) && isMaterialUnit(estimate.unit) && isRate(estimate.quantity)).map((estimate) => ({ ...estimate, source }));
      save(projectId, { ...current, estimates: [...kept, ...added] });
    },
    setElement(projectId, conditionId, element) {
      const current = load(projectId);
      const elements = { ...current.elements };
      if (element === null) delete elements[conditionId];
      else if (isElement(element)) elements[conditionId] = element;
      else return;
      save(projectId, { ...current, elements });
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

let example: MaterialesState | null = null;

/** The sample building of the simulated app starts with its materials declared; any other project starts empty. */
function exampleSeed(projectId: string): MaterialesState | null {
  if (!IS_MOCK || projectId !== MOCK_SEED.buildingProjectId) return null;
  return (example ??= exampleMateriales());
}

/** The store the app uses. Swap this one line for the API implementation when the backend keeps materials. */
let activeStore: MaterialesStore | null = null;

export function getMaterialesStore(): MaterialesStore {
  activeStore ??= createLocalStorageMaterialesStore(undefined, { seed: exampleSeed });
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
  setElement: (conditionId: string, element: ElementKey | null) => void;
  setEstimates: (source: string, estimates: readonly Omit<MaterialEstimate, 'source'>[]) => void;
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
      setElement: (conditionId, element) => store.setElement(projectId, conditionId, element),
      setEstimates: (source, estimates) => store.setEstimates(projectId, source, estimates),
    }),
    [state, store, projectId],
  );
}
