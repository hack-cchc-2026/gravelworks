import { useCallback, useMemo, useSyncExternalStore } from 'react';
import { IS_MOCK } from '../../api';
import { MOCK_SEED } from '../../api/mock';
import { getGestionStore } from '../../gestion/store';
import type { Prices } from '../../itemizado/prices';
import { todayOf, type Day } from '../dates';
import type { CotizacionesState, QuoteRequest } from '../model';
import { alertasDeCondiciones, condicionesDeInvitado, type AlertaCondicion, type ContextoAlertas, type TiposDeCambio } from './alertas';
import { MONEDAS, type Correccion, type Correcciones, type CorreccionesDe, type Moneda } from './types';

/**
 * What the person decided about the conditions of a project, apart from the quotes themselves: the exchange rates of today, the alerts
 * dismissed and the conditions corrected or marked «No es una condición». It lives under its own key so the saved quotes stay as they were.
 */
export type Ajustes = {
  tiposDeCambio: TiposDeCambio;
  descartadas: readonly string[];
  correcciones: Correcciones;
};

export const AJUSTES_VACIOS: Ajustes = { tiposDeCambio: {}, descartadas: [], correcciones: {} };

const storageKey = (projectId: string) => `gw:cotizaciones-condiciones:${projectId}`;

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

function leerCorreccion(valor: unknown): Correccion | null {
  if (!isRecord(valor)) return null;
  const correccion: Correccion = {};
  if (valor.ignorar === true) correccion.ignorar = true;
  if (typeof valor.numero === 'number' && Number.isFinite(valor.numero) && valor.numero > 0) correccion.numero = valor.numero;
  if (typeof valor.fecha === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(valor.fecha)) correccion.fecha = valor.fecha;
  if (typeof valor.incluido === 'boolean') correccion.incluido = valor.incluido;
  return Object.keys(correccion).length > 0 ? correccion : null;
}

/** What is saved, cleaned: whatever does not have the shape is dropped. */
export function leerAjustes(raw: string | null): Ajustes | null {
  if (!raw) return null;
  try {
    const datos: unknown = JSON.parse(raw);
    if (!isRecord(datos)) return AJUSTES_VACIOS;
    const tiposDeCambio: TiposDeCambio = {};
    if (isRecord(datos.tiposDeCambio)) {
      for (const moneda of MONEDAS) {
        const valor = datos.tiposDeCambio[moneda];
        if (typeof valor === 'number' && Number.isFinite(valor) && valor > 0) tiposDeCambio[moneda] = valor;
      }
    }
    const descartadas = Array.isArray(datos.descartadas) ? datos.descartadas.filter((id): id is string => typeof id === 'string') : [];
    const correcciones: Record<string, CorreccionesDe> = {};
    if (isRecord(datos.correcciones)) {
      for (const [inviteeId, porClave] of Object.entries(datos.correcciones)) {
        if (!isRecord(porClave)) continue;
        const limpias: Record<string, Correccion> = {};
        for (const [clave, valor] of Object.entries(porClave)) {
          const correccion = leerCorreccion(valor);
          if (correccion) limpias[clave] = correccion;
        }
        if (Object.keys(limpias).length > 0) correcciones[inviteeId] = limpias;
      }
    }
    return { tiposDeCambio, descartadas, correcciones };
  } catch {
    return AJUSTES_VACIOS;
  }
}

export interface AjustesStore {
  get(projectId: string): Ajustes;
  update(projectId: string, change: (ajustes: Ajustes) => Ajustes): void;
  subscribe(projectId: string, listener: () => void): () => void;
}

export type AjustesOptions = {
  /** What a project shows while nothing was ever saved for it (the example of the simulated app). */
  seed?: (projectId: string) => Ajustes | null;
};

function safeLocalStorage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

export function createLocalStorageAjustesStore(storage: Storage | null = safeLocalStorage(), options: AjustesOptions = {}): AjustesStore {
  const listeners = new Map<string, Set<() => void>>();
  const cache = new Map<string, { raw: string | null; ajustes: Ajustes }>();
  const memoryOnly = new Set<string>();

  function load(projectId: string): Ajustes {
    const kept = cache.get(projectId);
    if (kept && memoryOnly.has(projectId)) return kept.ajustes;
    let raw: string | null = null;
    try {
      raw = storage?.getItem(storageKey(projectId)) ?? null;
    } catch {
      raw = kept?.raw ?? null;
    }
    if (kept && kept.raw === raw) return kept.ajustes;
    const ajustes = leerAjustes(raw) ?? options.seed?.(projectId) ?? AJUSTES_VACIOS;
    cache.set(projectId, { raw, ajustes });
    return ajustes;
  }

  function save(projectId: string, ajustes: Ajustes) {
    const raw = JSON.stringify(ajustes);
    cache.set(projectId, { raw, ajustes });
    try {
      storage?.setItem(storageKey(projectId), raw);
      memoryOnly.delete(projectId);
    } catch {
      memoryOnly.add(projectId);
    }
    listeners.get(projectId)?.forEach((listener) => listener());
  }

  return {
    get: load,
    update(projectId, change) {
      const current = load(projectId);
      const next = change(current);
      if (next !== current) save(projectId, next);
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

/** In the simulated app the two sample projects start with the dollar of today written, so the example shows an alert. */
function exampleSeed(projectId: string): Ajustes | null {
  if (!IS_MOCK) return null;
  return projectId === MOCK_SEED.projectId || projectId === MOCK_SEED.buildingProjectId ? { ...AJUSTES_VACIOS, tiposDeCambio: { USD: 980 } } : null;
}

let activeStore: AjustesStore | null = null;

export function getAjustesStore(): AjustesStore {
  activeStore ??= createLocalStorageAjustesStore(undefined, { seed: exampleSeed });
  return activeStore;
}

/** For tests: use another store, or `null` to go back to the default one. */
export function setAjustesStore(store: AjustesStore | null): void {
  activeStore = store;
}

// --- Pure changes ---

export function setTipoDeCambio(ajustes: Ajustes, moneda: Moneda, valor: number | null): Ajustes {
  const tiposDeCambio = { ...ajustes.tiposDeCambio };
  if (valor === null) delete tiposDeCambio[moneda];
  else if (Number.isFinite(valor) && valor > 0) tiposDeCambio[moneda] = valor;
  else return ajustes;
  return { ...ajustes, tiposDeCambio };
}

export function descartar(ajustes: Ajustes, alertaId: string): Ajustes {
  return ajustes.descartadas.includes(alertaId) ? ajustes : { ...ajustes, descartadas: [...ajustes.descartadas, alertaId] };
}

/** Writes (or, with `null`, removes) what the person corrected of a condition of an invitee. */
export function setCorreccion(ajustes: Ajustes, inviteeId: string, clave: string, correccion: Correccion | null): Ajustes {
  const deEste = { ...(ajustes.correcciones[inviteeId] ?? {}) };
  if (correccion === null) delete deEste[clave];
  else deEste[clave] = correccion;
  const correcciones = { ...ajustes.correcciones };
  if (Object.keys(deEste).length === 0) delete correcciones[inviteeId];
  else correcciones[inviteeId] = deEste;
  return { ...ajustes, correcciones };
}

// --- Reading them ---

/** The close of the tender: the key date of Gestión when it has one, and the one of the request when not. */
export function cierreDeLicitacion(projectId: string, request: Pick<QuoteRequest, 'closingDate'>): Day {
  try {
    return getGestionStore().get(projectId).fechas.cierre ?? request.closingDate;
  } catch {
    return request.closingDate;
  }
}

export type OpcionesAlertas = { hoy?: Day; preciosItemizado?: Prices; moneda?: ContextoAlertas['moneda'] };

/** The context of the alerts of one request, with what the person decided in the project. */
export function contextoDeAlertas(projectId: string, request: QuoteRequest, ajustes: Ajustes, opciones: OpcionesAlertas = {}): ContextoAlertas {
  return {
    hoy: opciones.hoy ?? todayOf(),
    cierre: cierreDeLicitacion(projectId, request),
    tiposDeCambio: ajustes.tiposDeCambio,
    correcciones: ajustes.correcciones,
    descartadas: new Set(ajustes.descartadas),
    moneda: opciones.moneda,
    preciosItemizado: opciones.preciosItemizado,
  };
}

/** The open alerts of every request of the project, for the Resumen. */
export function alertasDelProyecto(projectId: string, state: CotizacionesState, ajustes: Ajustes, opciones: OpcionesAlertas = {}): AlertaCondicion[] {
  return state.requests.flatMap((request) => alertasDeCondiciones(request, contextoDeAlertas(projectId, request, ajustes, opciones)));
}

export type UseAjustes = Ajustes & { update: (change: (ajustes: Ajustes) => Ajustes) => void };

/** What the person decided about the conditions of a project, kept in step with the store. */
export function useAjustes(projectId: string): UseAjustes {
  const store = getAjustesStore();
  const subscribe = useCallback((listener: () => void) => store.subscribe(projectId, listener), [store, projectId]);
  const ajustes = useSyncExternalStore(
    subscribe,
    () => store.get(projectId),
    () => AJUSTES_VACIOS,
  );
  return useMemo(() => ({ ...ajustes, update: (change) => store.update(projectId, change) }), [ajustes, store, projectId]);
}

/** What the Resumen shows of the conditions: how many alerts are open, and whether any is serious. `null` when there is none. */
export function resumenDeCondiciones(
  projectId: string,
  state: CotizacionesState,
  ajustes: Ajustes,
  opciones: OpcionesAlertas = {},
): { count: number; danger: boolean } | null {
  const alertas = alertasDelProyecto(projectId, state, ajustes, opciones);
  return alertas.length === 0 ? null : { count: alertas.length, danger: alertas.some((alerta) => alerta.tone === 'danger') };
}

/** The currencies a request has a number for: the ones whose rate of today is worth asking. */
export function monedasConValor(request: QuoteRequest, ajustes: Pick<Ajustes, 'correcciones'>, hoy: string): Moneda[] {
  const encontradas = new Set<Moneda>();
  for (const invitee of request.invitees) {
    if (invitee.status === 'declino') continue;
    for (const condicion of condicionesDeInvitado(invitee, { hoy, correcciones: ajustes.correcciones })) {
      if (condicion.tipo === 'tipo-cambio' && condicion.valor.valor !== null) encontradas.add(condicion.valor.moneda);
    }
  }
  return MONEDAS.filter((moneda) => encontradas.has(moneda));
}
