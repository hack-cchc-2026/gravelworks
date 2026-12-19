import { useCallback, useMemo, useSyncExternalStore } from 'react';
import type { Page, Point } from '../../api/types';
import type { Vec2 } from '../geometry';
import { EMPTY_LEVELS, type Level, type LevelsState, type RefPoint, type Zone } from './types';

/**
 * Where the levels of a project live. The backend does not keep them yet, so the app uses
 * `createLocalStorageLevelsStore`; when the API has them, only a new implementation of this interface is needed.
 */
export interface LevelsStore {
  get(projectId: string): LevelsState;
  set(projectId: string, state: LevelsState): void;
  /** Calls `listener` after every change to the project, also from another tab. Returns how to stop. */
  subscribe(projectId: string, listener: () => void): () => void;
}

export const levelsStorageKey = (projectId: string) => `gw:niveles:${projectId}`;

const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const unit = (value: unknown): value is number => finite(value) && value >= 0 && value <= 1;

function readPoint(value: unknown): Point | null {
  if (typeof value !== 'object' || value === null) return null;
  const { x, y } = value as Record<string, unknown>;
  return unit(x) && unit(y) ? { x, y } : null;
}

function readVec(value: unknown): Vec2 | null {
  if (typeof value !== 'object' || value === null) return null;
  const { x, y } = value as Record<string, unknown>;
  return finite(x) && finite(y) ? { x, y } : null;
}

function readZone(value: unknown): Zone | null {
  if (typeof value !== 'object' || value === null) return null;
  const { x0, y0, x1, y1 } = value as Record<string, unknown>;
  if (!unit(x0) || !unit(y0) || !unit(x1) || !unit(y1) || !(x1 > x0) || !(y1 > y0)) return null;
  return { x0, y0, x1, y1 };
}

function readRef(value: unknown): RefPoint | null {
  if (typeof value !== 'object' || value === null) return null;
  const { image, building } = value as Record<string, unknown>;
  const point = readPoint(image);
  return point ? { image: point, building: readVec(building) } : null;
}

function readLevel(value: unknown): Level | null {
  if (typeof value !== 'object' || value === null) return null;
  const item = value as Record<string, unknown>;
  if (typeof item.id !== 'string' || typeof item.pageId !== 'string') return null;
  const refs = Array.isArray(item.refs) ? item.refs.map(readRef).filter((ref): ref is RefPoint => ref !== null).slice(0, 2) : [];
  return {
    id: item.id,
    name: typeof item.name === 'string' ? item.name : '',
    pageId: item.pageId,
    zone: readZone(item.zone),
    refs,
    elevation: finite(item.elevation) ? item.elevation : 0,
    conditionIds: Array.isArray(item.conditionIds) && item.conditionIds.length > 0 && item.conditionIds.every((id) => typeof id === 'string') ? (item.conditionIds as string[]) : null,
  };
}

/** What was saved, cleaned: anything that does not fit is dropped or put back to a safe value. */
export function readLevels(raw: string | null): LevelsState | null {
  if (!raw) return null;
  try {
    const data: unknown = JSON.parse(raw);
    if (typeof data !== 'object' || data === null) return null;
    const { levels } = data as { levels?: unknown };
    return { levels: Array.isArray(levels) ? levels.map(readLevel).filter((level): level is Level => level !== null) : [] };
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

/** Levels in `localStorage` under `gw:niveles:<projectId>`. If the browser refuses to save, they live until the page closes. */
export function createLocalStorageLevelsStore(storage: Storage | null = safeLocalStorage()): LevelsStore {
  const listeners = new Map<string, Set<() => void>>();
  // Kept in memory too, so `get` returns the same object until something changes (needed by `useSyncExternalStore`).
  const cache = new Map<string, { raw: string | null; state: LevelsState }>();
  const memoryOnly = new Set<string>();

  function readRaw(projectId: string): string | null {
    if (!storage) return cache.get(projectId)?.raw ?? null;
    try {
      return storage?.getItem(levelsStorageKey(projectId)) ?? null;
    } catch {
      return cache.get(projectId)?.raw ?? null;
    }
  }

  function load(projectId: string): LevelsState {
    const kept = cache.get(projectId);
    if (kept && memoryOnly.has(projectId)) return kept.state;
    const raw = readRaw(projectId);
    if (kept && kept.raw === raw) return kept.state;
    const state = readLevels(raw) ?? EMPTY_LEVELS;
    cache.set(projectId, { raw, state });
    return state;
  }

  return {
    get: load,
    set(projectId, state) {
      const raw = JSON.stringify(state);
      cache.set(projectId, { raw, state });
      try {
        storage?.setItem(levelsStorageKey(projectId), raw);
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
        if (event.key === levelsStorageKey(projectId)) listener();
      };
      window.addEventListener('storage', onStorage);
      return () => {
        set.delete(listener);
        window.removeEventListener('storage', onStorage);
      };
    },
  };
}

let activeStore: LevelsStore | null = null;

export function getLevelsStore(): LevelsStore {
  activeStore ??= createLocalStorageLevelsStore();
  return activeStore;
}

/** For tests: use another store, or `null` to go back to the default one. */
export function setLevelsStore(store: LevelsStore | null): void {
  activeStore = store;
}

export type UseLevels = {
  levels: Level[];
  /** Applies a change to the latest saved levels, so two quick changes do not overwrite each other. */
  update: (change: (levels: Level[]) => Level[]) => void;
};

/** The levels of a project, kept in step with the store. */
export function useLevels(projectId: string): UseLevels {
  const store = getLevelsStore();
  const subscribe = useCallback((listener: () => void) => store.subscribe(projectId, listener), [store, projectId]);
  const state = useSyncExternalStore(
    subscribe,
    () => store.get(projectId),
    () => EMPTY_LEVELS,
  );
  return useMemo(
    () => ({
      levels: state.levels,
      update: (change) => {
        const current = store.get(projectId).levels;
        const next = change(current);
        if (next !== current) store.set(projectId, { levels: next });
      },
    }),
    [state, store, projectId],
  );
}

let counter = 0;
/** A new id for a level: unique in the browser, which is where levels live. */
export const newLevelId = () => `nivel-${Date.now().toString(36)}-${(counter += 1)}`;

/** Floor-to-floor height of the suggested levels, in meters. */
export const SUGGESTED_STOREY_M = 2.5;

const ORDINALS = ['Primer', 'Segundo', 'Tercer', 'Cuarto', 'Quinto', 'Sexto', 'Séptimo', 'Octavo', 'Noveno', 'Décimo'];

/** «Primer nivel», «Segundo nivel», and «Nivel 11» past the tenth. */
export const levelName = (index: number) => (index < ORDINALS.length ? `${ORDINALS[index]} nivel` : `Nivel ${index + 1}`);

const plain = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** Whether the sheet looks like a floor plan, by its name: it says «planta» or «nivel». */
export const isPlanSheet = (page: Page) => /planta|nivel/.test(plain(page.name));

/**
 * «Sugerir niveles»: one level per floor plan sheet, in the order of the sheets, every `SUGGESTED_STOREY_M` meters.
 * The elevations are a guess to edit.
 */
export function suggestLevels(pages: Page[], makeId: () => string = newLevelId): Level[] {
  return [...pages]
    .filter(isPlanSheet)
    .sort((a, b) => a.page_number - b.page_number)
    .map((page, index) => ({
      id: makeId(),
      name: levelName(index),
      pageId: page.id,
      zone: null,
      refs: [],
      elevation: Math.round(index * SUGGESTED_STOREY_M * 100) / 100,
      conditionIds: null,
    }));
}
