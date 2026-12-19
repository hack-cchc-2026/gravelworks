import type { Day } from '../gestion/dates';
import type { GestionState } from '../gestion/types';
import { Calendario } from './Calendario';
import { eventosDe } from './eventos';
import { leerSnapshot } from './fuentes';

type Props = { projectId: string; projectName: string; state: GestionState; today: Day };

/** The calendar of one project, inside Gestión: the same component as the board, with only this project's dates. */
export function CalendarioProyecto({ projectId, projectName, state, today }: Props) {
  const snapshot = leerSnapshot({ id: projectId, name: projectName || 'Proyecto' }, state);
  const eventos = eventosDe([snapshot], { mias: false, projectId: '', persona: '' }, null);
  return <Calendario events={eventos} today={today} nombre={projectName || 'Proyecto'} mostrarProyecto={false} />;
}
