import { ESTADO_LABEL, type Estado, type Tarea } from '../gestion/types';
import { porFecha } from '../gestion/vistas';

/**
 * The columns of the board, in the order a task usually moves. «Acusó recibo» is a state of Gestión too, so it has its
 * own column between «Solicitada» and «En curso»: a task never disappears from the board.
 */
export const COLUMNAS: readonly Estado[] = ['pendiente', 'solicitada', 'acuso', 'en-curso', 'bloqueada', 'entregada'];

export type Columna = { estado: Estado; label: string; tareas: Tarea[] };

export function columnasKanban(tareas: readonly Tarea[]): Columna[] {
  return COLUMNAS.map((estado) => ({ estado, label: ESTADO_LABEL[estado], tareas: tareas.filter((tarea) => tarea.estado === estado).sort(porFecha) }));
}

/** The state next to this one, to the left (`-1`) or to the right (`1`); `null` at the edge. */
export function estadoVecino(estado: Estado, paso: -1 | 1): Estado | null {
  const index = COLUMNAS.indexOf(estado) + paso;
  return COLUMNAS[index] ?? null;
}
