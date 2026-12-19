import { getCotizacionesStore } from '../cotizaciones/store';
import { getEntregablesStore } from '../entregables/store';
import type { Day } from '../gestion/dates';
import { getGestionStore } from '../gestion/store';
import type { Estado, GestionState } from '../gestion/types';
import { marcarHecha, type MarcarResult } from './hecha';
import type { ProjectRef, Snapshot } from './types';

/**
 * What every module of a project holds, read from the stores the modules write to. `gestion` can be given when the
 * caller already has it live (the Gestión screen), so the board and the screen never disagree.
 */
export function leerSnapshot(project: ProjectRef, gestion?: GestionState): Snapshot {
  const entregables = getEntregablesStore().get(project.id);
  const cotizaciones = getCotizacionesStore().get(project.id);
  return {
    project,
    gestion: gestion ?? getGestionStore().get(project.id),
    entregables: entregables.items.length === 0 ? null : entregables,
    cotizaciones: cotizaciones.requests.length === 0 ? null : cotizaciones,
  };
}

/**
 * Applies a change to the latest saved Gestión of a project, as `useGestion().update` does: two quick changes do not
 * overwrite each other. `false` when the change did not apply (Gestión refused it, or nothing changed).
 */
export function cambiarGestion(projectId: string, change: (state: GestionState) => GestionState): boolean {
  const store = getGestionStore();
  const current = store.get(projectId);
  const next = change(current);
  if (next === current) return false;
  store.set(projectId, next);
  return true;
}


/**
 * Marks a task of a project as done in the store of Gestión. Gestión's rule stands: without the document or link
 * delivered nothing is saved and the caller gets `necesita-documento`, to ask for it. `anterior` is the state the task
 * had, so «Deshacer» can put it back.
 */
export function marcarEnGestion(projectId: string, tareaId: string, today: Day, entregado?: string): { kind: MarcarResult['kind']; anterior: Estado | null } {
  const store = getGestionStore();
  const current = store.get(projectId);
  const anterior = current.tareas.find((tarea) => tarea.id === tareaId)?.estado ?? null;
  const result = marcarHecha(current, tareaId, today, entregado);
  if (result.kind === 'ok') store.set(projectId, result.state);
  return { kind: result.kind, anterior };
}
