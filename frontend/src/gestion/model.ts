import type { Day } from './dates';
import type { Estado, Fechas, GestionState, Persona, Tarea } from './types';

/** A short id that does not repeat inside one project. */
export function newId(prefix: 'persona' | 'tarea'): string {
  return `${prefix}:${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}

export type TareaResult = { ok: true; tarea: Tarea } | { ok: false; error: string };

export const MISSING_DELIVERY = 'Escribe el documento o el enlace que entregaron.';

/**
 * A task with a patch applied. «Entregada» needs the document or link that was delivered, even if it is only its
 * name; without it the change is refused. `estadoDesde` moves only when the state really changes.
 */
export function patchTarea(tarea: Tarea, patch: Partial<Omit<Tarea, 'id'>>, today: Day): TareaResult {
  const next: Tarea = { ...tarea, ...patch };
  if (next.titulo.trim() === '') return { ok: false, error: 'Falta el título.' };
  if (next.estado === 'entregada' && next.entregado.trim() === '') return { ok: false, error: MISSING_DELIVERY };
  if (next.estado !== tarea.estado) next.estadoDesde = today;
  return { ok: true, tarea: next };
}

function mapTarea(state: GestionState, id: string, change: (tarea: Tarea) => Tarea | null): GestionState {
  let touched = false;
  const tareas = state.tareas.map((tarea) => {
    if (tarea.id !== id) return tarea;
    const next = change(tarea);
    if (next === null) return tarea;
    touched = true;
    return next;
  });
  return touched ? { ...state, tareas } : state;
}

export function addTarea(state: GestionState, tarea: Tarea): GestionState {
  return { ...state, tareas: [...state.tareas, tarea] };
}

/** Saves an edit of a task. Saving counts as accepting a proposed task: the person looked at it. */
export function updateTarea(state: GestionState, id: string, patch: Partial<Omit<Tarea, 'id'>>, today: Day): GestionState {
  return mapTarea(state, id, (tarea) => {
    const result = patchTarea(tarea, { propuesta: false, ...patch }, today);
    return result.ok ? result.tarea : null;
  });
}

/** Changes only the state. Refused (state unchanged) when «entregada» has no document yet and none is given. */
export function setEstado(state: GestionState, id: string, estado: Estado, today: Day, entregado?: string): GestionState {
  return mapTarea(state, id, (tarea) => {
    if (tarea.estado === estado && (entregado === undefined || entregado === tarea.entregado)) return null;
    const result = patchTarea(tarea, { estado, propuesta: false, ...(entregado === undefined ? {} : { entregado: entregado.trim() }) }, today);
    return result.ok ? result.tarea : null;
  });
}

export function aceptarTarea(state: GestionState, id: string): GestionState {
  return mapTarea(state, id, (tarea) => (tarea.propuesta ? { ...tarea, propuesta: false } : null));
}

export function aceptarTodas(state: GestionState): GestionState {
  return state.tareas.some((tarea) => tarea.propuesta) ? { ...state, tareas: state.tareas.map((tarea) => ({ ...tarea, propuesta: false })) } : state;
}

export function removeTarea(state: GestionState, id: string): GestionState {
  return state.tareas.some((tarea) => tarea.id === id) ? { ...state, tareas: state.tareas.filter((tarea) => tarea.id !== id) } : state;
}

/** Only one person studies the tender: marking someone unmarks the rest. */
function withSingleResponsable(equipo: Persona[], marked: Persona | undefined): Persona[] {
  if (!marked?.responsableEstudio) return equipo;
  return equipo.map((persona) => (persona.id === marked.id || !persona.responsableEstudio ? persona : { ...persona, responsableEstudio: false }));
}

export function addPersona(state: GestionState, persona: Persona): GestionState {
  return { ...state, equipo: withSingleResponsable([...state.equipo, persona], persona) };
}

export function updatePersona(state: GestionState, id: string, patch: Partial<Omit<Persona, 'id'>>): GestionState {
  const current = state.equipo.find((persona) => persona.id === id);
  if (!current) return state;
  const next = { ...current, ...patch };
  return { ...state, equipo: withSingleResponsable(state.equipo.map((persona) => (persona.id === id ? next : persona)), next) };
}

/** Removes a person. Their tasks stay, without a responsable. */
export function removePersona(state: GestionState, id: string): GestionState {
  if (!state.equipo.some((persona) => persona.id === id)) return state;
  return {
    ...state,
    equipo: state.equipo.filter((persona) => persona.id !== id),
    tareas: state.tareas.map((tarea) => (tarea.responsableId === id ? { ...tarea, responsableId: null } : tarea)),
  };
}

export function setFechas(state: GestionState, fechas: Fechas): GestionState {
  return { ...state, fechas };
}

export function responsableDelEstudio(equipo: readonly Persona[]): Persona | undefined {
  return equipo.find((persona) => persona.responsableEstudio);
}

/** Every area in use: the fixed ones first, then those people wrote. */
export function areasEnUso(state: GestionState, fixed: readonly string[]): string[] {
  const extra = new Set<string>();
  for (const area of [...state.equipo.map((persona) => persona.area), ...state.tareas.map((tarea) => tarea.area)]) {
    const clean = area.trim();
    if (clean !== '' && !fixed.includes(clean)) extra.add(clean);
  }
  return [...fixed, ...extra];
}
