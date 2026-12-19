import type { Day } from '../gestion/dates';
import { plazoDe, type TareaAsignada } from './carga';

export type ContadorCampana = {
  vencidas: number;
  /** Due today. */
  hoy: number;
  /** What the bell shows: the late ones and the ones due today. */
  total: number;
};

/** The count of the bell: the late tasks of the person and the ones due today. A delivered task never counts. */
export function contadorCampana(tareas: readonly TareaAsignada[], today: Day): ContadorCampana {
  const abiertas = tareas.filter((item) => item.tarea.estado !== 'entregada' && !item.tarea.propuesta);
  const vencidas = abiertas.filter((item) => plazoDe(item.tarea, today) === 'vencida').length;
  const hoy = abiertas.filter((item) => plazoDe(item.tarea, today) === 'hoy').length;
  return { vencidas, hoy, total: vencidas + hoy };
}
