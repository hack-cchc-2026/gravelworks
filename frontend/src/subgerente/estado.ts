import { useCallback, useSyncExternalStore } from 'react';
import { addDays, isDay, type Day } from '../gestion/dates';
import { AGENTES, AREAS, type Agente, type Area, type Riesgo } from './types';

/** Todo lo que el agente recuerda, en `gw:subgerente`. Nada de esto sale del navegador. */
export type Deshacer =
  | { tipo: 'agenda'; id: string }
  | { tipo: 'tarea'; projectId: string; tareaId: string }
  | { tipo: 'consulta'; projectId: string; consultaId: string };

export type Hecha = {
  id: string;
  titulo: string;
  porque: string;
  area: Area;
  agente?: Agente;
  riesgo: Riesgo;
  proyecto: { id: string; nombre: string };
  /** `auto`: lo hizo solo, por ser de bajo riesgo. `aprobada`: la persona hizo clic. */
  modo: 'auto' | 'aprobada';
  /** Momento ISO. */
  en: string;
  dia: Day;
  /** Lo que hay que borrar para volver atrás. `null`: no hay nada que deshacer (un borrador copiado, un correo abierto). */
  deshacer: Deshacer | null;
  deshecha: boolean;
};

export type ItemAgenda = { id: string; titulo: string; dia: Day; descripcion: string; proyecto: { id: string; nombre: string } };

export type EstadoSubgerente = {
  pospuestas: Record<string, Day>;
  descartadas: Record<string, string>;
  hechas: Hecha[];
  agenda: ItemAgenda[];
  /** Por área; lo que no está escrito está encendido. */
  autonomia: Partial<Record<Area, boolean>>;
  /** Prioridad 1 que la persona ya vio al abrir la portada. */
  vistas: string[];
  ultimaVisita: string | null;
};

export const ESTADO_VACIO: EstadoSubgerente = { pospuestas: {}, descartadas: {}, hechas: [], agenda: [], autonomia: {}, vistas: [], ultimaVisita: null };

export const CLAVE_SUBGERENTE = 'gw:subgerente';

const esRegistro = (valor: unknown): valor is Record<string, unknown> => typeof valor === 'object' && valor !== null && !Array.isArray(valor);
const texto = (valor: unknown): string => (typeof valor === 'string' ? valor : '');

function leerProyecto(valor: unknown): { id: string; nombre: string } | null {
  return esRegistro(valor) && typeof valor.id === 'string' ? { id: valor.id, nombre: texto(valor.nombre) } : null;
}

function leerDeshacer(valor: unknown): Deshacer | null {
  if (!esRegistro(valor)) return null;
  if (valor.tipo === 'agenda' && typeof valor.id === 'string') return { tipo: 'agenda', id: valor.id };
  if (valor.tipo === 'tarea' && typeof valor.projectId === 'string' && typeof valor.tareaId === 'string') return { tipo: 'tarea', projectId: valor.projectId, tareaId: valor.tareaId };
  if (valor.tipo === 'consulta' && typeof valor.projectId === 'string' && typeof valor.consultaId === 'string') return { tipo: 'consulta', projectId: valor.projectId, consultaId: valor.consultaId };
  return null;
}

function leerHecha(valor: unknown): Hecha | null {
  if (!esRegistro(valor) || typeof valor.id !== 'string') return null;
  const proyecto = leerProyecto(valor.proyecto);
  const area = AREAS.find((item) => item === valor.area);
  if (!proyecto || !area || !isDay(valor.dia)) return null;
  return {
    id: valor.id,
    titulo: texto(valor.titulo),
    porque: texto(valor.porque),
    area,
    ...(AGENTES.find((item) => item === valor.agente) ? { agente: valor.agente as Agente } : {}),
    riesgo: valor.riesgo === 'alto' ? 'alto' : 'bajo',
    proyecto,
    modo: valor.modo === 'auto' ? 'auto' : 'aprobada',
    en: texto(valor.en),
    dia: valor.dia,
    deshacer: leerDeshacer(valor.deshacer),
    deshecha: valor.deshecha === true,
  };
}

function leerAgenda(valor: unknown): ItemAgenda | null {
  if (!esRegistro(valor) || typeof valor.id !== 'string' || !isDay(valor.dia)) return null;
  const proyecto = leerProyecto(valor.proyecto);
  return proyecto ? { id: valor.id, titulo: texto(valor.titulo), dia: valor.dia, descripcion: texto(valor.descripcion), proyecto } : null;
}

/** Lo guardado, limpio. Un valor roto no tumba nada: vuelve al estado vacío. */
export function leerEstado(raw: string | null): EstadoSubgerente {
  let data: unknown = null;
  try {
    data = raw === null ? null : JSON.parse(raw);
  } catch {
    return ESTADO_VACIO;
  }
  if (!esRegistro(data)) return ESTADO_VACIO;
  const pospuestas: Record<string, Day> = {};
  if (esRegistro(data.pospuestas)) for (const [id, dia] of Object.entries(data.pospuestas)) if (isDay(dia)) pospuestas[id] = dia;
  const descartadas: Record<string, string> = {};
  if (esRegistro(data.descartadas)) for (const [id, cuando] of Object.entries(data.descartadas)) descartadas[id] = texto(cuando);
  const autonomia: Partial<Record<Area, boolean>> = {};
  if (esRegistro(data.autonomia)) for (const area of AREAS) if (typeof data.autonomia[area] === 'boolean') autonomia[area] = data.autonomia[area] as boolean;
  return {
    pospuestas,
    descartadas,
    hechas: Array.isArray(data.hechas) ? data.hechas.map(leerHecha).filter((item): item is Hecha => item !== null) : [],
    agenda: Array.isArray(data.agenda) ? data.agenda.map(leerAgenda).filter((item): item is ItemAgenda => item !== null) : [],
    autonomia,
    vistas: Array.isArray(data.vistas) ? data.vistas.filter((id): id is string => typeof id === 'string') : [],
    ultimaVisita: typeof data.ultimaVisita === 'string' ? data.ultimaVisita : null,
  };
}

// ── Cambios puros ─────────────────────────────────────────────────────────────────────────────────────────────

export const autonomiaEncendida = (estado: EstadoSubgerente, area: Area): boolean => estado.autonomia[area] !== false;

export function setAutonomia(estado: EstadoSubgerente, area: Area, encendida: boolean): EstadoSubgerente {
  return { ...estado, autonomia: { ...estado.autonomia, [area]: encendida } };
}

/** Pospone hasta `hoy` más un día: mañana vuelve a aparecer. */
export function posponer(estado: EstadoSubgerente, id: string, hoy: Day, dias = 1): EstadoSubgerente {
  return { ...estado, pospuestas: { ...estado.pospuestas, [id]: addDays(hoy, dias) } };
}

/** Vuelve a mostrar una acción pospuesta. */
export function quitarPospuesta(estado: EstadoSubgerente, id: string): EstadoSubgerente {
  if (!(id in estado.pospuestas)) return estado;
  const { [id]: _quitada, ...resto } = estado.pospuestas;
  return { ...estado, pospuestas: resto };
}

export function descartar(estado: EstadoSubgerente, id: string, ahora: Date): EstadoSubgerente {
  return { ...estado, descartadas: { ...estado.descartadas, [id]: ahora.toISOString() } };
}

export function registrarHecha(estado: EstadoSubgerente, hecha: Hecha): EstadoSubgerente {
  return { ...estado, hechas: [...estado.hechas.filter((item) => item.id !== hecha.id), hecha] };
}

export function agregarAgenda(estado: EstadoSubgerente, item: ItemAgenda): EstadoSubgerente {
  return { ...estado, agenda: [...estado.agenda.filter((actual) => actual.id !== item.id), item] };
}

export function quitarAgenda(estado: EstadoSubgerente, id: string): EstadoSubgerente {
  return { ...estado, agenda: estado.agenda.filter((item) => item.id !== id) };
}

/** Lo hecho queda en el registro pero marcado como deshecho: el agente no lo vuelve a hacer solo. */
export function marcarDeshecha(estado: EstadoSubgerente, id: string): EstadoSubgerente {
  return { ...estado, hechas: estado.hechas.map((item) => (item.id === id ? { ...item, deshecha: true } : item)) };
}

export function marcarVistas(estado: EstadoSubgerente, ids: readonly string[], ahora: Date): EstadoSubgerente {
  const vistas = [...new Set([...estado.vistas, ...ids])];
  return { ...estado, vistas, ultimaVisita: ahora.toISOString() };
}

export const yaHecha = (estado: EstadoSubgerente, id: string): boolean => estado.hechas.some((item) => item.id === id && !item.deshecha);

/** Si alguna vez se hizo (también si se deshizo): lo que se deshace no se vuelve a hacer solo. */
export const seIntento = (estado: EstadoSubgerente, id: string): boolean => estado.hechas.some((item) => item.id === id);

/** Una acción sigue pendiente si no está hecha, ni se descartó, ni está pospuesta. Lo deshecho vuelve a la lista, a la espera de la persona. */
export function estaPendiente(estado: EstadoSubgerente, id: string, hoy: Day): boolean {
  if (yaHecha(estado, id) || id in estado.descartadas) return false;
  const hasta = estado.pospuestas[id];
  return hasta === undefined || hasta <= hoy;
}

// ── El almacén ────────────────────────────────────────────────────────────────────────────────────────────────

export interface AlmacenSubgerente {
  get(): EstadoSubgerente;
  /** Aplica el cambio sobre lo último guardado, para que dos cambios seguidos no se pisen. */
  update(change: (estado: EstadoSubgerente) => EstadoSubgerente): void;
  subscribe(listener: () => void): () => void;
}

function almacenamiento(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

export function crearAlmacenSubgerente(storage: Storage | null = almacenamiento()): AlmacenSubgerente {
  const listeners = new Set<() => void>();
  let cache: { raw: string | null; estado: EstadoSubgerente } | null = null;
  // Sin dónde guardar (o si el navegador lo rechaza), lo último que se cambió vive en memoria.
  let soloMemoria = storage === null;
  const notify = () => listeners.forEach((listener) => listener());

  function get(): EstadoSubgerente {
    if (soloMemoria && cache !== null) return cache.estado;
    let raw: string | null = null;
    try {
      raw = storage?.getItem(CLAVE_SUBGERENTE) ?? null;
    } catch {
      raw = cache?.raw ?? null;
    }
    // El mismo objeto mientras el texto guardado no cambie (lo pide `useSyncExternalStore`).
    if (cache === null || cache.raw !== raw) cache = { raw, estado: leerEstado(raw) };
    return cache.estado;
  }

  return {
    get,
    update(change) {
      const actual = get();
      const siguiente = change(actual);
      if (siguiente === actual) return;
      const raw = JSON.stringify(siguiente);
      try {
        storage?.setItem(CLAVE_SUBGERENTE, raw);
        cache = { raw, estado: siguiente };
      } catch {
        // El navegador no deja guardar: el cambio vive en memoria hasta que se cierre la página.
        soloMemoria = true;
        cache = { raw: cache?.raw ?? null, estado: siguiente };
      }
      notify();
    },
    subscribe(listener) {
      listeners.add(listener);
      const onStorage = (event: StorageEvent) => {
        if (event.key === CLAVE_SUBGERENTE || event.key === null) listener();
      };
      if (typeof window !== 'undefined') window.addEventListener('storage', onStorage);
      return () => {
        listeners.delete(listener);
        if (typeof window !== 'undefined') window.removeEventListener('storage', onStorage);
      };
    },
  };
}

let activo: AlmacenSubgerente | null = null;

export function getAlmacenSubgerente(): AlmacenSubgerente {
  activo ??= crearAlmacenSubgerente();
  return activo;
}

/** Para las pruebas: otro almacén, o `null` para volver al del navegador. */
export function setAlmacenSubgerente(almacen: AlmacenSubgerente | null): void {
  activo = almacen;
}

export function useEstadoSubgerente(): { estado: EstadoSubgerente; update: AlmacenSubgerente['update'] } {
  const almacen = getAlmacenSubgerente();
  const subscribe = useCallback((listener: () => void) => almacen.subscribe(listener), [almacen]);
  const estado = useSyncExternalStore(subscribe, almacen.get, () => ESTADO_VACIO);
  return { estado, update: almacen.update };
}
