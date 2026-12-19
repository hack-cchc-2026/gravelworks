import type { Day } from '../gestion/dates';
import { setEstado } from '../gestion/model';
import type { Estado, GestionState } from '../gestion/types';

export type MarcarResult =
  /** The state with the task delivered. */
  | { kind: 'ok'; state: GestionState }
  /** Gestión asks for the document or link that was delivered; nothing changed. */
  | { kind: 'necesita-documento' }
  /** There is no such task, or it was already delivered. */
  | { kind: 'sin-cambio' };

/**
 * Marks a task as done, which in Gestión is «entregada». The rule of Gestión is not skipped: a task needs the document
 * or link that was delivered, either the one it already has or the one given. Without it nothing changes and the
 * caller has to ask for it (the same step Gestión shows).
 */
export function marcarHecha(state: GestionState, tareaId: string, today: Day, entregado?: string): MarcarResult {
  const tarea = state.tareas.find((item) => item.id === tareaId);
  if (!tarea || tarea.estado === 'entregada') return { kind: 'sin-cambio' };
  const documento = (entregado ?? tarea.entregado).trim();
  if (documento === '') return { kind: 'necesita-documento' };
  const next = setEstado(state, tareaId, 'entregada', today, documento);
  return next === state ? { kind: 'sin-cambio' } : { kind: 'ok', state: next };
}

/** The state a task goes back to when someone unticks it: «en curso», the same state Gestión falls back to. */
export const ESTADO_AL_REABRIR: Estado = 'en-curso';

/** Takes a delivered task back to `estado` (by default «en curso»). A task that is not delivered is left as it is. */
export function reabrirTarea(state: GestionState, tareaId: string, today: Day, estado: Estado = ESTADO_AL_REABRIR): GestionState {
  const tarea = state.tareas.find((item) => item.id === tareaId);
  return tarea?.estado === 'entregada' && estado !== 'entregada' ? setEstado(state, tareaId, estado, today) : state;
}
