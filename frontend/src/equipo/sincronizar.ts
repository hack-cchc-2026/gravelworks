import type { GestionStore } from '../gestion/store';
import { migrarEquipos, type ResultadoMigracion } from './migracion';
import type { EquipoStore } from './store';
import { newId } from './store';

/** Whether a project has something saved in the browser. A project that only shows the sample is left as it is. */
export function estaGuardado(projectId: string): boolean {
  try {
    return localStorage.getItem(`gw:gestion:${projectId}`) !== null;
  } catch {
    return false;
  }
}

/**
 * Links the team of every project to the directory and saves it: the directory gets the people it did not have, and
 * a project with something saved gets the link on its team. A project that has nothing saved (the sample of the
 * simulation) is not written: that would freeze its dates, and its people are found by name anyway. Running it again
 * changes nothing.
 */
export function sincronizarEquipos(
  equipo: EquipoStore,
  gestion: GestionStore,
  projectIds: readonly string[],
  options: { guardado?: (projectId: string) => boolean; makeId?: () => string } = {},
): ResultadoMigracion {
  const { guardado = estaGuardado, makeId = () => newId('dir') } = options;
  const directorio = equipo.get();
  const proyectos = projectIds.map((projectId) => ({ projectId, equipo: gestion.get(projectId).equipo }));
  const result = migrarEquipos(directorio.personas, proyectos, makeId);
  if (result.directorioCambio) equipo.set({ ...directorio, personas: result.personas });
  for (const projectId of result.proyectosCambiados) {
    if (!guardado(projectId)) continue;
    const migrado = result.proyectos.find((proyecto) => proyecto.projectId === projectId);
    if (migrado) gestion.set(projectId, { ...gestion.get(projectId), equipo: migrado.equipo });
  }
  return result;
}
