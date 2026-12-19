import { useCallback, useMemo, useSyncExternalStore } from 'react';
import { IS_MOCK } from '../api';
import { isDay, todayDay, type Day } from '../gestion/dates';
import { ejemploDirectorio } from './ejemplo';
import { CONTRATOS, EMPTY_EQUIPO, TIPOS, personaVacia, type Aviso, type Contrato, type EquipoState, type PersonaDirectorio, type Tipo } from './types';

/**
 * Where the directory of the company lives. The backend does not keep it yet, so the app uses
 * `createLocalStorageEquipoStore`; when the API has it, only a new implementation of this interface is needed.
 */
export interface EquipoStore {
  get(): EquipoState;
  set(state: EquipoState): void;
  /** Calls `listener` after every change, also from another tab. Returns how to stop. */
  subscribe(listener: () => void): () => void;
}

const KEY = 'gw:equipo';

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const text = (value: unknown): string => (typeof value === 'string' ? value : '');
const day = (value: unknown): Day | null => (isDay(value) ? value : null);

let counter = 0;
/** An id that does not repeat in the directory. */
export function newId(prefix = 'dir'): string {
  counter += 1;
  return `${prefix}:${Date.now().toString(36)}${counter.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

function readPersona(value: unknown): PersonaDirectorio | null {
  if (!isRecord(value) || typeof value.id !== 'string' || typeof value.nombre !== 'string' || value.nombre.trim() === '') return null;
  const tipo: Tipo = TIPOS.includes(value.tipo as Tipo) ? (value.tipo as Tipo) : 'planta';
  const contrato: Contrato | null = CONTRATOS.includes(value.contrato as Contrato) ? (value.contrato as Contrato) : null;
  const tarifa = typeof value.tarifa === 'number' && Number.isFinite(value.tarifa) && value.tarifa >= 0 ? value.tarifa : null;
  return {
    ...personaVacia(value.id),
    nombre: value.nombre,
    cargo: text(value.cargo),
    area: text(value.area),
    correo: text(value.correo),
    telefono: text(value.telefono),
    notas: text(value.notas),
    tipo,
    activo: value.activo !== false,
    empresa: text(value.empresa),
    rutEmpresa: text(value.rutEmpresa),
    especialidad: text(value.especialidad),
    contrato,
    tarifa,
    tarifaUnidad: text(value.tarifaUnidad),
    contratoDesde: day(value.contratoDesde),
    contratoHasta: day(value.contratoHasta),
  };
}

/** What was saved, cleaned: anything that does not fit is dropped or put back to a safe value. */
export function readEquipo(raw: string | null): EquipoState | null {
  if (!raw) return null;
  try {
    const data: unknown = JSON.parse(raw);
    if (!isRecord(data)) return null;
    const personas = Array.isArray(data.personas) ? data.personas.map(readPersona).filter((persona): persona is PersonaDirectorio => persona !== null) : [];
    const avisos: Record<string, Aviso> = {};
    if (isRecord(data.avisos)) {
      for (const [id, aviso] of Object.entries(data.avisos)) {
        if (!isRecord(aviso)) continue;
        const fecha = day(aviso.fecha);
        const tareas = typeof aviso.tareas === 'number' && Number.isFinite(aviso.tareas) && aviso.tareas >= 0 ? Math.floor(aviso.tareas) : null;
        if (fecha !== null && tareas !== null) avisos[id] = { fecha, tareas };
      }
    }
    return { personas, yoId: typeof data.yoId === 'string' ? data.yoId : null, avisos };
  } catch {
    return null;
  }
}

/** What the store shows when nothing was saved. `null` means an empty directory. */
export type Seed = () => EquipoState | null;

function safeLocalStorage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

/**
 * The directory in `localStorage` under `gw:equipo`. With nothing saved it shows the `seed`, if there is one, and
 * keeps it as saved the first time the person changes something. If the browser refuses to save, the change lives
 * until the page closes.
 */
export function createLocalStorageEquipoStore(storage: Storage | null = safeLocalStorage(), seed: Seed | null = null): EquipoStore {
  const listeners = new Set<() => void>();
  // Kept in memory too, so `get` returns the same object until something changes (needed by `useSyncExternalStore`).
  let cache: { raw: string | null; state: EquipoState } | null = null;
  let memoryOnly = false;

  function load(): EquipoState {
    if (cache && memoryOnly) return cache.state;
    let raw: string | null = null;
    try {
      raw = storage?.getItem(KEY) ?? null;
    } catch {
      raw = cache?.raw ?? null;
    }
    if (cache && cache.raw === raw) return cache.state;
    const state = readEquipo(raw) ?? (raw === null && seed ? seed() : null) ?? EMPTY_EQUIPO;
    cache = { raw, state };
    return state;
  }

  return {
    get: load,
    set(state) {
      const raw = JSON.stringify(state);
      cache = { raw, state };
      try {
        storage?.setItem(KEY, raw);
        memoryOnly = false;
      } catch {
        memoryOnly = true;
      }
      listeners.forEach((listener) => listener());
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

let activeStore: EquipoStore | null = null;

export function getEquipoStore(): EquipoStore {
  activeStore ??= createLocalStorageEquipoStore(safeLocalStorage(), IS_MOCK ? () => ejemploDirectorio(todayDay()) : null);
  return activeStore;
}

/** For tests: use another store, or `null` to go back to the default one. */
export function setEquipoStore(store: EquipoStore | null): void {
  activeStore = store;
}

export type UseEquipo = {
  state: EquipoState;
  /** Applies a change to the latest saved state, so two quick changes do not overwrite each other. */
  update: (change: (state: EquipoState) => EquipoState) => void;
};

/** The directory, kept in step with the store. */
export function useEquipo(): UseEquipo {
  const store = getEquipoStore();
  const subscribe = useCallback((listener: () => void) => store.subscribe(listener), [store]);
  const state = useSyncExternalStore(subscribe, () => store.get(), () => EMPTY_EQUIPO);
  return useMemo(
    () => ({
      state,
      update: (change) => {
        const next = change(store.get());
        if (next !== store.get()) store.set(next);
      },
    }),
    [state, store],
  );
}
