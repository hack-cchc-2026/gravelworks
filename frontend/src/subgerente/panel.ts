import { registrarProveedorAcciones, type AccionPropuesta } from '../assistant/viewAgent/acciones';
import { accionesPropuestas } from './motor';
import type { Accion } from './types';

/** An action of the Orquestador as the panel of a view shows it: what, why and where to do it. */
export function comoPropuesta(accion: Accion): AccionPropuesta {
  const to = accion.ver ?? (accion.ejecutar.tipo === 'link' ? accion.ejecutar.to : undefined);
  return { id: accion.id, titulo: accion.titulo, porque: accion.porque, ...(to ? { to } : {}) };
}

/**
 * Connects the Orquestador to «Lo que propongo aquí» in the agent panel of every view: the same actions as the home,
 * for this project and in the same order of priority. Imported once by the app frame.
 */
export function conectarPanel(): () => void {
  registrarProveedorAcciones((projectId) => accionesPropuestas({ projectId }).map(comoPropuesta));
  return () => registrarProveedorAcciones(null);
}
