import { addDays, diffDays, type Day } from '../gestion/dates';
import type { Estado, Persona, Sobre, Tarea } from '../gestion/types';
import { ESTADOS_ENTREGABLE, SOBRES_ENTREGABLE, type Entregable, type EntregablesState, type EstadoEntregable, type SobreEntregable } from './types';

/** Days before the closing of the tender that an item expires when nobody chose another date. */
export const DIAS_ANTES_DEL_CIERRE = 2;

/** A short id that does not repeat inside one project. */
export function newId(): string {
  return `entregable:${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}

/** The day an item expires by default: two days before the closing in Gestión, or none while the closing is not set. */
export function vencimientoPorDefecto(cierre: Day | null): Day | null {
  return cierre === null ? null : addDays(cierre, -DIAS_ANTES_DEL_CIERRE);
}

/** Ready or delivered: nothing is left to do about it. */
export const estaCerrado = (item: Pick<Entregable, 'estado'>): boolean => item.estado === 'listo' || item.estado === 'entregado';

/** Overdue: the expiry passed and the item is neither ready nor delivered. Used by the figures and by the Resumen. */
export function estaVencido(item: Pick<Entregable, 'estado' | 'vencimiento'>, today: Day): boolean {
  return item.vencimiento !== null && item.vencimiento < today && !estaCerrado(item);
}

export type Cifras = { total: number; listos: number; entregados: number; vencidos: number };

/** The figures of the head. «Listos» counts both the ready and the delivered ones. */
export function cifras(items: readonly Entregable[], today: Day): Cifras {
  return {
    total: items.length,
    listos: items.filter(estaCerrado).length,
    entregados: items.filter((item) => item.estado === 'entregado').length,
    vencidos: items.filter((item) => estaVencido(item, today)).length,
  };
}

/** The sentence of the head: how many are ready and how many are late. */
export function resumenCorto(items: readonly Entregable[], today: Day): string {
  if (items.length === 0) return 'Sin entregables todavía.';
  const { total, listos, vencidos } = cifras(items, today);
  const base = `${listos} de ${total} listos`;
  return vencidos > 0 ? `${base}, ${vencidos} ${vencidos === 1 ? 'vencido' : 'vencidos'}` : base;
}

/** Filter value that matches the items nobody is in charge of. */
export const SIN_RESPONSABLE = '__sin-responsable';

export type Filtro = {
  /** Empty means everyone; `SIN_RESPONSABLE` means nobody; otherwise a person id. */
  responsable: string;
  /** Empty means every state. */
  estado: EstadoEntregable | '';
};

export const SIN_FILTRO: Filtro = { responsable: '', estado: '' };

/** The id of the person if they still are in the team, otherwise `null`. */
export function responsableVigente(item: Pick<Entregable, 'responsableId'>, equipo: readonly Pick<Persona, 'id'>[]): string | null {
  return item.responsableId !== null && equipo.some((persona) => persona.id === item.responsableId) ? item.responsableId : null;
}

export function filtrar(items: readonly Entregable[], filtro: Filtro, equipo: readonly Pick<Persona, 'id'>[]): Entregable[] {
  return items.filter((item) => {
    if (filtro.estado !== '' && item.estado !== filtro.estado) return false;
    if (filtro.responsable === '') return true;
    const vigente = responsableVigente(item, equipo);
    return filtro.responsable === SIN_RESPONSABLE ? vigente === null : vigente === filtro.responsable;
  });
}

/** The earliest expiry first; an item without date goes last, in the order it was created. */
function porVencimiento(a: Entregable, b: Entregable): number {
  if (a.vencimiento === b.vencimiento) return 0;
  if (a.vencimiento === null) return 1;
  if (b.vencimiento === null) return -1;
  return a.vencimiento.localeCompare(b.vencimiento);
}

export type GrupoSobre = { sobre: SobreEntregable; items: Entregable[] };

/** The items of each envelope, in the usual order of the envelopes. An envelope with no items is left out. */
export function agruparPorSobre(items: readonly Entregable[]): GrupoSobre[] {
  return SOBRES_ENTREGABLE.map((sobre) => ({ sobre, items: items.filter((item) => item.sobre === sobre).sort(porVencimiento) })).filter((grupo) => grupo.items.length > 0);
}

/**
 * «vence en 3 días», «venció hace 2 días», or «sin fecha». An item that is ready or delivered no longer has a deadline
 * to count: its text is empty and the row shows only the date.
 */
export function textoPlazo(item: Pick<Entregable, 'vencimiento' | 'estado'>, today: Day): { text: string; tone: 'late' | 'soon' | 'none' } {
  if (item.vencimiento === null) return { text: 'Sin vencimiento', tone: 'none' };
  if (estaCerrado(item)) return { text: '', tone: 'none' };
  const left = diffDays(today, item.vencimiento);
  const tone = left < 0 ? 'late' : left <= 3 ? 'soon' : 'none';
  if (left === 0) return { text: 'Vence hoy', tone };
  if (left === 1) return { text: 'Vence mañana', tone };
  if (left === -1) return { text: 'Venció ayer', tone };
  return { text: left > 0 ? `Vence en ${left} días` : `Venció hace ${-left} días`, tone };
}

export const addEntregable = (state: EntregablesState, item: Entregable): EntregablesState => ({ ...state, items: [...state.items, item] });

export function updateEntregable(state: EntregablesState, id: string, patch: Partial<Omit<Entregable, 'id'>>): EntregablesState {
  let touched = false;
  const items = state.items.map((item) => {
    if (item.id !== id) return item;
    touched = true;
    return { ...item, ...patch };
  });
  return touched ? { ...state, items } : state;
}

export function removeEntregable(state: EntregablesState, id: string): EntregablesState {
  const items = state.items.filter((item) => item.id !== id);
  return items.length === state.items.length ? state : { ...state, items };
}

/** The list replaced by the one of the simulated reading. */
export const reemplazarItems = (state: EntregablesState, items: Entregable[]): EntregablesState => ({ ...state, items });

/** The envelope of an item as Gestión writes it. */
const SOBRE_DE_GESTION: Record<SobreEntregable, Sobre> = { administrativo: 'Administrativo', tecnico: 'Técnico', economico: 'Económico' };

/**
 * The id of the task of Gestión made from an item. It comes from the item, so asking twice finds the same task instead of
 * making another one, and nothing has to be added to the saved tasks to know where they came from.
 */
export const idTareaDeEntregable = (entregableId: string): string => `tarea:de-${entregableId}`;

/** The task of Gestión for an item, if it exists (it is gone once someone deletes it there). */
export const tareaDeEntregable = (item: Pick<Entregable, 'id'>, tareas: readonly Pick<Tarea, 'id'>[]): string | null => {
  const id = idTareaDeEntregable(item.id);
  return tareas.some((tarea) => tarea.id === id) ? id : null;
};

/**
 * A task of Gestión with the same name, responsable and expiry as the item. An item still being prepared starts the task
 * «en curso»; any other starts «pendiente», because the task has no document yet.
 */
export function tareaDesdeEntregable(item: Entregable, equipo: readonly Persona[], today: Day): Tarea {
  const responsableId = responsableVigente(item, equipo);
  const persona = equipo.find((candidate) => candidate.id === responsableId);
  const estado: Estado = item.estado === 'en-preparacion' ? 'en-curso' : 'pendiente';
  return {
    id: idTareaDeEntregable(item.id),
    titulo: item.nombre,
    sobre: SOBRE_DE_GESTION[item.sobre],
    area: persona?.area ?? '',
    responsableId,
    fecha: item.vencimiento,
    estado,
    nota: item.fuente,
    entregado: '',
    propuesta: false,
    clave: null,
    estadoDesde: today,
  };
}

export const isEstado = (value: unknown): value is EstadoEntregable => ESTADOS_ENTREGABLE.includes(value as EstadoEntregable);
