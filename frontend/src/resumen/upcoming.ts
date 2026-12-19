import { diffDays, type Day } from './days';
import { resumenLinks } from './links';
import { ESTADO_LABEL, isEntregada, responsableOf, type GestionData } from './sources/gestion';

export type UpcomingItem = {
  id: string;
  kind: 'tarea' | 'hito';
  label: string;
  day: Day;
  /** Who is in charge, for a task that has someone or an area. */
  who: string | null;
  /** The state of a task, written for people. */
  estado: string | null;
  overdue: boolean;
  to: string | null;
};

export const UPCOMING_LIMIT = 5;

export const HITOS = [
  ['cierre', 'Cierre de la licitación'],
  ['boletaVence', 'Vence la boleta de garantía'],
  ['consultas', 'Consultas al mandante'],
  ['respuestas', 'Respuestas del mandante'],
  ['visita', 'Visita a terreno'],
] as const;

/**
 * The nearest dates of the tender: the dates of Gestión that have not passed and the tasks that are not delivered,
 * the late ones first because they are the most pressing. The close and the expiry of the boleta are always shown when saved.
 * A task without date is not a date.
 */
export function upcomingItems(gestion: GestionData | null, projectId: string, today: Day, limit: number = UPCOMING_LIMIT): UpcomingItem[] {
  if (!gestion) return [];
  const to = resumenLinks.gestion(projectId);
  const items: UpcomingItem[] = [];
  for (const [key, label] of HITOS) {
    const day = gestion.fechas[key];
    if (day !== null && day >= today) items.push({ id: `hito:${key}`, kind: 'hito', label, day, who: null, estado: null, overdue: false, to });
  }
  for (const tarea of gestion.tareas) {
    if (tarea.fecha === null || isEntregada(tarea)) continue;
    items.push({
      id: `tarea:${tarea.id}`,
      kind: 'tarea',
      label: tarea.titulo || 'Tarea sin título',
      day: tarea.fecha,
      who: responsableOf(tarea, gestion.equipo),
      estado: ESTADO_LABEL[tarea.estado] ?? null,
      overdue: tarea.fecha < today,
      to,
    });
  }
  const byDay = (a: UpcomingItem, b: UpcomingItem) => diffDays(b.day, a.day) || (a.kind === b.kind ? 0 : a.kind === 'hito' ? -1 : 1);
  // The close and the expiry of the boleta are always there: the nearest tasks fill the rest.
  const fixed = items.filter((item) => item.id === 'hito:cierre' || item.id === 'hito:boletaVence');
  const rest = items.filter((item) => !fixed.includes(item)).sort(byDay);
  return [...fixed, ...rest.slice(0, Math.max(limit - fixed.length, 0))].sort(byDay);
}

export type NextDate = { label: string; day: Day };

/** The next close or boleta expiry, if one is saved and has not passed. */
export function nextDate(gestion: GestionData | null, today: Day): NextDate | null {
  if (!gestion) return null;
  const candidates: NextDate[] = [];
  if (gestion.fechas.cierre !== null && gestion.fechas.cierre >= today) candidates.push({ label: 'Cierre', day: gestion.fechas.cierre });
  if (gestion.fechas.boletaVence !== null && gestion.fechas.boletaVence >= today) candidates.push({ label: 'Boleta', day: gestion.fechas.boletaVence });
  return candidates.sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0))[0] ?? null;
}
