import { personKey } from '../cartera/team';
import { addDays, diffDays, type Day } from '../gestion/dates';
import { SIN_RESPONSABLE, type Filtro, type Snapshot, type TableroTask } from './types';

/** Days between today and a close that the board counts as «cierres próximos». */
export const CIERRES_DIAS = 14;

export const SIN_FILTRO: Filtro = { mias: false, projectId: '', persona: '', estado: 'abiertas' };

/** 0 is Monday, 6 is Sunday: the week of the board starts on Monday, as in Chile. */
export function diaDeSemana(day: Day): number {
  return (new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7;
}

/** The Monday of the week of `day`. */
export const lunesDe = (day: Day): Day => addDays(day, -diaDeSemana(day));

/** The Sunday that ends the week of `day`. */
export const domingoDe = (day: Day): Day => addDays(day, 6 - diaDeSemana(day));

/** Every task of every project, with who is in charge as a name. A person that left the team is nobody. */
export function tareasDe(snapshots: readonly Snapshot[]): TableroTask[] {
  return snapshots.flatMap(({ project, gestion }) =>
    gestion.tareas.map((tarea): TableroTask => {
      const persona = gestion.equipo.find((item) => item.id === tarea.responsableId);
      return { key: `${project.id}:${tarea.id}`, projectId: project.id, projectName: project.name, tarea, responsable: persona?.nombre.trim() || null };
    }),
  );
}

export const estaAbierta = (task: TableroTask): boolean => task.tarea.estado !== 'entregada';

/** Whether a name (or nobody, `null`) passes the filter of person and the «Mías» switch. */
export function personaPasa(nombre: string | null, filtro: Pick<Filtro, 'mias' | 'persona'>, me: string | null): boolean {
  const key = nombre === null ? null : personKey(nombre);
  if (filtro.mias && (me === null || key !== personKey(me))) return false;
  if (filtro.persona === '') return true;
  return filtro.persona === SIN_RESPONSABLE ? key === null : key === filtro.persona;
}

/**
 * The tasks that pass the filter. The state filter is left out on purpose: the figures count what is open whatever
 * the list shows (see `filtrarPorEstado`).
 */
export function filtrarTareas(tasks: readonly TableroTask[], filtro: Filtro, me: string | null): TableroTask[] {
  return tasks.filter((task) => (filtro.projectId === '' || task.projectId === filtro.projectId) && personaPasa(task.responsable, filtro, me));
}

export function filtrarPorEstado(tasks: readonly TableroTask[], estado: Filtro['estado']): TableroTask[] {
  if (estado === 'todas') return [...tasks];
  if (estado === 'abiertas') return tasks.filter(estaAbierta);
  return tasks.filter((task) => task.tarea.estado === estado);
}

export type GrupoId = 'vencidas' | 'hoy' | 'semana' | 'adelante' | 'sin-fecha' | 'hechas';

export const GRUPO_LABEL: Record<GrupoId, string> = {
  vencidas: 'Vencidas',
  hoy: 'Hoy',
  semana: 'Esta semana',
  adelante: 'Más adelante',
  'sin-fecha': 'Sin fecha',
  hechas: 'Entregadas',
};

export const GRUPOS: readonly GrupoId[] = ['vencidas', 'hoy', 'semana', 'adelante', 'sin-fecha', 'hechas'];

/**
 * Where a date falls relative to today: before it is late; today; until the Sunday of this week; later; or no date.
 * «Esta semana» means the rest of the week (tomorrow to Sunday), so a task is never in two groups.
 */
export function grupoDe(fecha: Day | null, today: Day): GrupoId {
  if (fecha === null) return 'sin-fecha';
  if (fecha < today) return 'vencidas';
  if (fecha === today) return 'hoy';
  return fecha <= domingoDe(today) ? 'semana' : 'adelante';
}

/** Earliest date first, then by project and title so the order does not move between renders. */
export function porFechaYProyecto(a: TableroTask, b: TableroTask): number {
  if (a.tarea.fecha !== b.tarea.fecha) {
    if (a.tarea.fecha === null) return 1;
    if (b.tarea.fecha === null) return -1;
    return a.tarea.fecha.localeCompare(b.tarea.fecha);
  }
  return a.projectName.localeCompare(b.projectName, 'es') || a.tarea.titulo.localeCompare(b.tarea.titulo, 'es') || a.key.localeCompare(b.key);
}

export type Grupo = { id: GrupoId; label: string; tasks: TableroTask[] };

/**
 * The tasks in Vencidas, Hoy, Esta semana, Más adelante and Sin fecha, in that order. A group with nothing is left out.
 * A delivered task is never late or due: it goes to a last group, Entregadas, which only shows when the filter asks for them.
 */
export function agruparTareas(tasks: readonly TableroTask[], today: Day): Grupo[] {
  const sorted = [...tasks].sort(porFechaYProyecto);
  const grupoOf = (task: TableroTask): GrupoId => (estaAbierta(task) ? grupoDe(task.tarea.fecha, today) : 'hechas');
  return GRUPOS.map((id) => ({ id, label: GRUPO_LABEL[id], tasks: sorted.filter((task) => grupoOf(task) === id) })).filter((grupo) => grupo.tasks.length > 0);
}

export type Cifras = { vencidas: number; hoy: number; semana: number; cierres: number };

/** A project whose cierre is today or in the next `CIERRES_DIAS` days. */
export function cierreProximo(cierre: Day | null, today: Day): boolean {
  if (cierre === null) return false;
  const dias = diffDays(today, cierre);
  return dias >= 0 && dias <= CIERRES_DIAS;
}

/** The four numbers of the head: late, today and this week count only what is still open; cierres count projects. */
export function cifrasDe(tasks: readonly TableroTask[], snapshots: readonly Snapshot[], today: Day): Cifras {
  const abiertas = tasks.filter(estaAbierta);
  const count = (id: GrupoId) => abiertas.filter((task) => grupoDe(task.tarea.fecha, today) === id).length;
  return {
    vencidas: count('vencidas'),
    hoy: count('hoy'),
    semana: count('semana'),
    cierres: snapshots.filter((snapshot) => cierreProximo(snapshot.gestion.fechas.cierre, today)).length,
  };
}

export type PersonaOpcion = { key: string; nombre: string };

/** The people of every project, one per name, for the filter and for «Yo soy». */
export function personasDe(snapshots: readonly Snapshot[]): PersonaOpcion[] {
  const found = new Map<string, PersonaOpcion>();
  for (const { gestion } of snapshots) {
    for (const persona of gestion.equipo) {
      const nombre = persona.nombre.trim();
      if (nombre !== '' && !found.has(personKey(nombre))) found.set(personKey(nombre), { key: personKey(nombre), nombre });
    }
  }
  return [...found.values()].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
}
