import { useCallback, useMemo, useSyncExternalStore } from 'react';
import { APU_LINE_TYPES, type Apu, type ApuLine, type ApuMap } from './apu';
import { DEFAULT_PERCENTAGES, type Percentages } from './summary';

/** A value of one project kept in `localStorage` under `<prefix>:<projectId>`, with the same behaviour as the prices. */
export type KeyedStore<T> = {
  get(projectId: string): T;
  set(projectId: string, value: T): void;
  subscribe(projectId: string, listener: () => void): () => void;
};

function safeLocalStorage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

/**
 * `get` returns the same object until the saved text changes (needed by `useSyncExternalStore`). If the browser refuses
 * to save, the change lives in memory until the page closes.
 */
export function createKeyedStore<T>(
  prefix: string,
  parse: (raw: string | null) => T,
  toJson: (value: T) => unknown,
  storage: Storage | null = safeLocalStorage(),
): KeyedStore<T> {
  const listeners = new Map<string, Set<() => void>>();
  const cache = new Map<string, { raw: string | null; value: T }>();
  const memoryOnly = new Set<string>();
  const storageKey = (projectId: string) => `${prefix}:${projectId}`;

  function load(projectId: string): T {
    const kept = cache.get(projectId);
    if (kept && memoryOnly.has(projectId)) return kept.value;
    let raw: string | null = null;
    try {
      raw = storage?.getItem(storageKey(projectId)) ?? null;
    } catch {
      raw = kept?.raw ?? null;
    }
    if (kept && kept.raw === raw) return kept.value;
    const value = parse(raw);
    cache.set(projectId, { raw, value });
    return value;
  }

  return {
    get: load,
    set(projectId, value) {
      const raw = JSON.stringify(toJson(value));
      cache.set(projectId, { raw, value });
      try {
        storage?.setItem(storageKey(projectId), raw);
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

export function parseJson(raw: string | null): unknown {
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const isAmount = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0;

const EMPTY_APUS: ApuMap = {};

function readLine(value: unknown): ApuLine | null {
  if (!isRecord(value)) return null;
  const { id, type, description, unit, yield: amount, price } = value;
  if (typeof id !== 'string' || id === '') return null;
  if (!APU_LINE_TYPES.some((known) => known === type)) return null;
  if (typeof description !== 'string' || typeof unit !== 'string' || !isAmount(amount) || !isAmount(price)) return null;
  return { id, type: type as ApuLine['type'], description, unit, yield: amount, price };
}

/** APUs from their saved text. What does not look like an APU is left out; an APU without lines is not one. */
export function readApus(raw: string | null): ApuMap {
  const data = parseJson(raw);
  if (!isRecord(data) || !isRecord(data.apus)) return EMPTY_APUS;
  const clean: Record<string, Apu> = {};
  for (const [key, apu] of Object.entries(data.apus)) {
    if (!isRecord(apu) || !Array.isArray(apu.lines)) continue;
    const lines = apu.lines.map(readLine).filter((line): line is ApuLine => line !== null);
    if (lines.length === 0) continue;
    clean[key] = typeof apu.origin === 'string' && apu.origin !== '' ? { lines, origin: apu.origin } : { lines };
  }
  return clean;
}

/** What is kept of a project besides its APUs: the percentages of the offer and the area row of the indicator. */
export type PresupuestoSettings = Percentages & { areaKey: string | null };

const DEFAULT_SETTINGS: PresupuestoSettings = { ...DEFAULT_PERCENTAGES, areaKey: null };

export function readSettings(raw: string | null): PresupuestoSettings {
  const data = parseJson(raw);
  if (!isRecord(data)) return DEFAULT_SETTINGS;
  const percent = (value: unknown, fallback: number) => (isAmount(value) && value <= 100 ? value : fallback);
  return {
    gg: percent(data.gg, DEFAULT_SETTINGS.gg),
    utilidades: percent(data.utilidades, DEFAULT_SETTINGS.utilidades),
    imprevistos: percent(data.imprevistos, DEFAULT_SETTINGS.imprevistos),
    areaKey: typeof data.areaKey === 'string' ? data.areaKey : null,
  };
}

let apuStore: KeyedStore<ApuMap> | null = null;
let settingsStore: KeyedStore<PresupuestoSettings> | null = null;

/** `gw:apu:<projectId>`: `{ apus: { <row key>: { lines } } }`. */
const getApuStore = () => (apuStore ??= createKeyedStore('gw:apu', readApus, (apus) => ({ apus })));
/** `gw:presupuesto:<projectId>`: the percentages and the area row. */
const getSettingsStore = () => (settingsStore ??= createKeyedStore('gw:presupuesto', readSettings, (settings) => settings));

export type UseApus = {
  apus: ApuMap;
  /** `null` removes the APU of the row. */
  setApu: (rowKey: string, apu: Apu | null) => void;
  /** Sets several at once, one save. */
  setMany: (entries: Readonly<Record<string, Apu>>) => void;
};

/** The APUs of a project, kept in step with `localStorage`. */
export function useApus(projectId: string): UseApus {
  const store = getApuStore();
  const subscribe = useCallback((listener: () => void) => store.subscribe(projectId, listener), [store, projectId]);
  const apus = useSyncExternalStore(
    subscribe,
    () => store.get(projectId),
    () => EMPTY_APUS,
  );
  return useMemo(() => {
    const save = (next: Record<string, Apu>) => store.set(projectId, next);
    return {
      apus,
      setApu(rowKey, apu) {
        const next = { ...store.get(projectId) };
        if (apu === null || apu.lines.length === 0) delete next[rowKey];
        else next[rowKey] = apu;
        save(next);
      },
      setMany(entries) {
        save({ ...store.get(projectId), ...entries });
      },
    };
  }, [apus, store, projectId]);
}

export type UseSettings = {
  settings: PresupuestoSettings;
  update: (patch: Partial<PresupuestoSettings>) => void;
};

export function usePresupuestoSettings(projectId: string): UseSettings {
  const store = getSettingsStore();
  const subscribe = useCallback((listener: () => void) => store.subscribe(projectId, listener), [store, projectId]);
  const settings = useSyncExternalStore(
    subscribe,
    () => store.get(projectId),
    () => DEFAULT_SETTINGS,
  );
  return useMemo(
    () => ({ settings, update: (patch) => store.set(projectId, { ...store.get(projectId), ...patch }) }),
    [settings, store, projectId],
  );
}
