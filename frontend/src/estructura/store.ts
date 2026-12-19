import { useCallback, useMemo, useSyncExternalStore } from 'react';
import { CONCRETE_GRADES, DEFAULT_GRADE, isAssumptionKey, type AssumptionKey, type AssumptionOverrides, type ConcreteGrade } from './assumptions';
import type { Use } from './formulas';
import { SEISMIC_ZONES, SOIL_TYPES, type SeismicZone, type SoilType } from './predesign';

/**
 * What the person wrote for a project. `slabArea`, `wallLength` and `columns` are `null` while they follow what is
 * measured (or what the tributary area asks for); `assumptions` holds only the values that were changed.
 */
export type StructureState = {
  /** `null` follows the levels of the building (Vista 3D); without them, 1 level and 2,34 m. */
  levels: number | null;
  floorHeight: number | null;
  slabArea: number | null;
  wallLength: number | null;
  span: number;
  use: Use;
  zone: SeismicZone;
  soil: SoilType;
  soilStress: number;
  grade: ConcreteGrade;
  columns: number | null;
  assumptions: AssumptionOverrides;
};

/** What there is while nothing is written: levels and floor height follow the building, a 4 m span, 200 kPa of soil. */
export const DEFAULT_STATE: StructureState = {
  levels: null,
  floorHeight: null,
  slabArea: null,
  wallLength: null,
  span: 4,
  use: 'vivienda',
  zone: 2,
  soil: 'C',
  soilStress: 200,
  grade: DEFAULT_GRADE,
  columns: null,
  assumptions: {},
};

export const storageKey = (projectId: string) => `gw:estructura:${projectId}`;

const positive = (value: unknown, fallback: number): number => (typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : fallback);
const orNull = (value: unknown): number | null => (typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null);

/** Reads what was saved. Anything that is not valid goes back to its default. */
export function readStructureState(raw: string | null): StructureState {
  if (!raw) return DEFAULT_STATE;
  try {
    const data: unknown = JSON.parse(raw);
    if (typeof data !== 'object' || data === null) return DEFAULT_STATE;
    const d = data as Record<string, unknown>;
    const assumptions: AssumptionOverrides = {};
    if (typeof d.assumptions === 'object' && d.assumptions !== null) {
      for (const [key, value] of Object.entries(d.assumptions)) {
        if (isAssumptionKey(key) && typeof value === 'number' && Number.isFinite(value) && value >= 0) assumptions[key] = value;
      }
    }
    return {
      levels: typeof d.levels === 'number' && d.levels >= 1 ? Math.round(d.levels) : null,
      floorHeight: typeof d.floorHeight === 'number' && d.floorHeight > 0 ? d.floorHeight : null,
      slabArea: orNull(d.slabArea),
      wallLength: orNull(d.wallLength),
      span: positive(d.span, DEFAULT_STATE.span),
      use: d.use === 'oficina' ? 'oficina' : 'vivienda',
      zone: SEISMIC_ZONES.find((zone) => zone === d.zone) ?? DEFAULT_STATE.zone,
      soil: SOIL_TYPES.find((soil) => soil === d.soil) ?? DEFAULT_STATE.soil,
      soilStress: positive(d.soilStress, DEFAULT_STATE.soilStress),
      grade: CONCRETE_GRADES.find((grade) => grade === d.grade) ?? DEFAULT_GRADE,
      columns: orNull(d.columns) === null ? null : Math.round(orNull(d.columns) as number),
      assumptions,
    };
  } catch {
    return DEFAULT_STATE;
  }
}

export type StructureStore = {
  get(projectId: string): StructureState;
  set(projectId: string, state: StructureState): void;
  subscribe(projectId: string, listener: () => void): () => void;
};

function safeLocalStorage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

/** The state in `localStorage` under `gw:estructura:<projectId>`. If the browser refuses to save, the change lives until the page closes. */
export function createLocalStorageStructureStore(storage: Storage | null = safeLocalStorage()): StructureStore {
  const listeners = new Map<string, Set<() => void>>();
  const cache = new Map<string, { raw: string | null; state: StructureState }>();
  const memoryOnly = new Set<string>();

  function get(projectId: string): StructureState {
    const kept = cache.get(projectId);
    if (kept && memoryOnly.has(projectId)) return kept.state;
    let raw: string | null = null;
    try {
      raw = storage?.getItem(storageKey(projectId)) ?? null;
    } catch {
      raw = kept?.raw ?? null;
    }
    if (kept && kept.raw === raw) return kept.state;
    const state = readStructureState(raw);
    cache.set(projectId, { raw, state });
    return state;
  }

  return {
    get,
    set(projectId, state) {
      const raw = JSON.stringify(state);
      cache.set(projectId, { raw, state });
      try {
        if (!storage) throw new Error('no storage');
        storage.setItem(storageKey(projectId), raw);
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

let activeStore: StructureStore | null = null;

export function getStructureStore(): StructureStore {
  activeStore ??= createLocalStorageStructureStore();
  return activeStore;
}

/** For tests: use another store, or `null` to go back to the default one. */
export function setStructureStore(store: StructureStore | null): void {
  activeStore = store;
}

export type UseStructure = {
  state: StructureState;
  update: (patch: Partial<Omit<StructureState, 'assumptions'>>) => void;
  /** Changes one assumption; `null` goes back to its default. */
  setAssumption: (key: AssumptionKey, value: number | null) => void;
};

export function useStructure(projectId: string): UseStructure {
  const store = getStructureStore();
  const subscribe = useCallback((listener: () => void) => store.subscribe(projectId, listener), [store, projectId]);
  const state = useSyncExternalStore(subscribe, () => store.get(projectId), () => DEFAULT_STATE);
  return useMemo(
    () => ({
      state,
      update: (patch) => store.set(projectId, { ...store.get(projectId), ...patch }),
      setAssumption: (key, value) => {
        const current = store.get(projectId);
        const assumptions = { ...current.assumptions };
        if (value === null) delete assumptions[key];
        else assumptions[key] = value;
        store.set(projectId, { ...current, assumptions });
      },
    }),
    [state, store, projectId],
  );
}
