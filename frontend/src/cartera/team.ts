import { diffDays, type Day } from '../resumen/days';
import { isEntregada, type GestionData, type GestionPersona, type GestionTarea } from '../resumen/sources/gestion';

/** A task of some project, with what is needed to act on it without opening the project. */
export type TeamTask = {
  projectId: string;
  projectName: string;
  tarea: GestionTarea;
  /** The people of that project, to reassign the task. */
  equipo: readonly GestionPersona[];
  overdue: boolean;
};

export type PersonLoad = {
  /** The name without case, accents or extra spaces: the same person in two projects is one person. */
  key: string;
  name: string;
  /** Open tasks, the nearest first; one without date goes last. */
  tasks: TeamTask[];
  delivered: number;
  overdue: number;
};

export type Team = {
  people: PersonLoad[];
  /** Open tasks nobody is in charge of. */
  unassigned: TeamTask[];
};

export type TeamSource = { projectId: string; projectName: string; gestion: GestionData };

export const personKey = (name: string): string =>
  name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();

const byDate = (a: TeamTask, b: TeamTask): number => {
  if (a.tarea.fecha === b.tarea.fecha) return 0;
  if (a.tarea.fecha === null) return 1;
  if (b.tarea.fecha === null) return -1;
  return diffDays(b.tarea.fecha, a.tarea.fecha);
};

/**
 * The tasks of every project by person. Delivered tasks only count; «acusó recibo» is still open. A task whose person
 * is not in the team of its project, or has no name, is unassigned. A person with no tasks is still listed.
 */
export function buildTeam(sources: readonly TeamSource[], today: Day): Team {
  const people = new Map<string, PersonLoad>();
  const unassigned: TeamTask[] = [];
  const person = (name: string): PersonLoad => {
    const key = personKey(name);
    let found = people.get(key);
    if (!found) {
      found = { key, name: name.trim(), tasks: [], delivered: 0, overdue: 0 };
      people.set(key, found);
    }
    return found;
  };

  for (const { projectId, projectName, gestion } of sources) {
    for (const persona of gestion.equipo) if (persona.nombre !== '') person(persona.nombre);
    for (const tarea of gestion.tareas) {
      const owner = gestion.equipo.find((persona) => persona.id === tarea.responsableId);
      const name = owner?.nombre ?? '';
      if (isEntregada(tarea)) {
        if (name !== '') person(name).delivered += 1;
        continue;
      }
      const overdue = tarea.fecha !== null && tarea.fecha < today;
      const task: TeamTask = { projectId, projectName, tarea, equipo: gestion.equipo, overdue };
      if (name === '') {
        unassigned.push(task);
        continue;
      }
      const load = person(name);
      load.tasks.push(task);
      if (overdue) load.overdue += 1;
    }
  }

  const list = [...people.values()];
  for (const load of list) load.tasks.sort(byDate);
  unassigned.sort(byDate);
  list.sort((a, b) => b.overdue - a.overdue || b.tasks.length - a.tasks.length || a.name.localeCompare(b.name, 'es'));
  return { people: list, unassigned };
}
