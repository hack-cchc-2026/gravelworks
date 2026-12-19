import { useCallback, useMemo, useSyncExternalStore } from 'react';
import { isDay, type Day } from './dates';
import { defaultSeed } from './ejemplo';
import {
  EMPTY_BOLETA,
  EMPTY_STATE,
  ESTADOS,
  SOBRES,
  type Boleta,
  type Clave,
  type Estado,
  type GestionState,
  type Persona,
  type Sobre,
  type Tarea,
} from './types';

/**
 * Where the management of a project lives. The backend does not keep it yet, so the app uses
 * `createLocalStorageGestionStore`; when the API has it, only a new implementation of this interface is needed.
 */
export interface GestionStore {
  get(projectId: string): GestionState;
  set(projectId: string, state: GestionState): void;
  /** Calls `listener` after every change to the project, also from another tab. Returns how to stop. */
  subscribe(projectId: string, listener: () => void): () => void;
}

/** What the store shows for a project that has nothing saved. `null` means an empty project. */
export type Seed = (projectId: string) => GestionState | null;

const storageKey = (projectId: string) => `gw:gestion:${projectId}`;

const CLAVES: readonly Clave[] = ['boleta-pedir', 'boleta-tener', 'balance', 'curriculums', 'experiencia', 'programa', 'itemizado', 'flujo', 'declaraciones', 'revision'];

const text = (value: unknown): string => (typeof value === 'string' ? value : '');
const day = (value: unknown): Day | null => (isDay(value) ? value : null);
const whole = (value: unknown): number | null => (typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null);

function readBoleta(value: unknown): Boleta {
  if (typeof value !== 'object' || value === null) return EMPTY_BOLETA;
  const { monto, vigenciaExigida, emision, duracion } = value as Record<string, unknown>;
  return { monto: whole(monto), vigenciaExigida: whole(vigenciaExigida), emision: day(emision), duracion: whole(duracion) };
}

function readPersona(value: unknown): Persona | null {
  if (typeof value !== 'object' || value === null) return null;
  const { id, nombre, area, contacto, responsableEstudio, directorioId } = value as Record<string, unknown>;
  if (typeof id !== 'string' || typeof nombre !== 'string' || nombre.trim() === '') return null;
  const persona: Persona = { id, nombre, area: text(area), contacto: text(contacto), responsableEstudio: responsableEstudio === true };
  return typeof directorioId === 'string' && directorioId !== '' ? { ...persona, directorioId } : persona;
}

function readTarea(value: unknown): Tarea | null {
  if (typeof value !== 'object' || value === null) return null;
  const item = value as Record<string, unknown>;
  if (typeof item.id !== 'string' || typeof item.titulo !== 'string') return null;
  const estado: Estado = ESTADOS.includes(item.estado as Estado) ? (item.estado as Estado) : 'pendiente';
  const entregado = text(item.entregado);
  // A delivered task without its document cannot exist: it goes back to «en curso» instead of lying.
  const safeEstado: Estado = estado === 'entregada' && entregado.trim() === '' ? 'en-curso' : estado;
  return {
    id: item.id,
    titulo: item.titulo,
    sobre: SOBRES.includes(item.sobre as Sobre) ? (item.sobre as Sobre) : 'Interno',
    area: text(item.area),
    responsableId: typeof item.responsableId === 'string' ? item.responsableId : null,
    fecha: day(item.fecha),
    estado: safeEstado,
    nota: text(item.nota),
    entregado,
    propuesta: item.propuesta === true,
    clave: CLAVES.includes(item.clave as Clave) ? (item.clave as Clave) : null,
    estadoDesde: day(item.estadoDesde) ?? '1970-01-01',
  };
}

/** What was saved, cleaned: anything that does not fit is dropped or put back to a safe value. */
export function readState(raw: string | null): GestionState | null {
  if (!raw) return null;
  try {
    const data: unknown = JSON.parse(raw);
    if (typeof data !== 'object' || data === null) return null;
    const { fechas, equipo, tareas } = data as { fechas?: unknown; equipo?: unknown; tareas?: unknown };
    const dates = (typeof fechas === 'object' && fechas !== null ? fechas : {}) as Record<string, unknown>;
    return {
      fechas: {
        cierre: day(dates.cierre),
        consultas: day(dates.consultas),
        respuestas: day(dates.respuestas),
        visita: day(dates.visita),
        boleta: readBoleta(dates.boleta),
      },
      equipo: Array.isArray(equipo) ? equipo.map(readPersona).filter((persona): persona is Persona => persona !== null) : [],
      tareas: Array.isArray(tareas) ? tareas.map(readTarea).filter((tarea): tarea is Tarea => tarea !== null) : [],
    };
  } catch {
    return null;
  }
}

/**
 * State in `localStorage` under `gw:gestion:<projectId>`. A project with nothing saved shows the `seed`, if
 * there is one, and keeps it as saved the first time the person changes something. If the browser refuses to
 * save, the change lives until the page closes.
 */
export function createLocalStorageGestionStore(storage: Storage | null = safeLocalStorage(), seed: Seed | null = null): GestionStore {
  const listeners = new Map<string, Set<() => void>>();
  // Kept in memory too, so `get` returns the same object until something changes (needed by `useSyncExternalStore`).
  const cache = new Map<string, { raw: string | null; state: GestionState }>();
  // Projects whose last save failed: the browser has an older copy (or none), so the in-memory one is the truth.
  const memoryOnly = new Set<string>();

  function readRaw(projectId: string): string | null {
    try {
      return storage?.getItem(storageKey(projectId)) ?? null;
    } catch {
      return cache.get(projectId)?.raw ?? null;
    }
  }

  function load(projectId: string): GestionState {
    const kept = cache.get(projectId);
    if (kept && memoryOnly.has(projectId)) return kept.state;
    const raw = readRaw(projectId);
    const cached = cache.get(projectId);
    if (cached && cached.raw === raw) return cached.state;
    // Nothing saved yet (not even an empty project): the seed. Saved but unreadable: an empty project.
    const saved = readState(raw);
    const fallback = raw === null && seed ? seed(projectId) : null;
    const state: GestionState = saved ?? fallback ?? EMPTY_STATE;
    cache.set(projectId, { raw, state });
    return state;
  }

  return {
    get: load,
    set(projectId, state) {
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

/** The store the app uses. Swap this one line for the API implementation when the backend keeps it. */
let activeStore: GestionStore | null = null;

export function getGestionStore(): GestionStore {
  activeStore ??= createLocalStorageGestionStore(safeLocalStorage(), defaultSeed);
  return activeStore;
}

/** For tests: use another store, or `null` to go back to the default one. */
export function setGestionStore(store: GestionStore | null): void {
  activeStore = store;
}

export type UseGestion = {
  state: GestionState;
  /** Applies a change to the latest saved state, so two quick changes do not overwrite each other. */
  update: (change: (state: GestionState) => GestionState) => void;
};

/** The management of a project, kept in step with the store. */
export function useGestion(projectId: string): UseGestion {
  const store = getGestionStore();
  const subscribe = useCallback((listener: () => void) => store.subscribe(projectId, listener), [store, projectId]);
  const state = useSyncExternalStore(
    subscribe,
    () => store.get(projectId),
    () => EMPTY_STATE,
  );
  return useMemo(
    () => ({
      state,
      update: (change) => {
        const next = change(store.get(projectId));
        if (next !== store.get(projectId)) store.set(projectId, next);
      },
    }),
    [state, store, projectId],
  );
}

