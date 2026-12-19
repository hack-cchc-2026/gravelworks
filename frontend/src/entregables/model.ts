import { addDays, diffDays, type Day } from '../gestion/dates';
import type { Persona } from '../gestion/types';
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

/** «vence en 3 días», «venció hace 2 días», or «sin fecha». */
export function textoPlazo(item: Pick<Entregable, 'vencimiento' | 'estado'>, today: Day): { text: string; tone: 'late' | 'soon' | 'none' } {
  if (item.vencimiento === null) return { text: 'Sin vencimiento', tone: 'none' };
  const left = diffDays(today, item.vencimiento);
  const tone = estaCerrado(item) ? 'none' : left < 0 ? 'late' : left <= 3 ? 'soon' : 'none';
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

export const isEstado = (value: unknown): value is EstadoEntregable => ESTADOS_ENTREGABLE.includes(value as EstadoEntregable);
