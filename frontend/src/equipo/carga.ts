import { diffDays, type Day } from '../gestion/dates';
import type { GestionState, Tarea } from '../gestion/types';
import { directorioDe } from './migracion';
import type { PersonaDirectorio, Tipo } from './types';

/** A project with its management, as read from the browser. */
export type ProyectoDatos = { projectId: string; nombre: string; state: GestionState };

/** An open task and the project it belongs to. */
export type TareaAsignada = { projectId: string; proyecto: string; tarea: Tarea };

/** «Esta semana» is today and the six days after it: the next seven days, whatever the weekday is. */
export const ESTA_SEMANA_DIAS = 7;

export type Plazo = 'vencida' | 'hoy' | 'semana' | 'despues' | 'sin-fecha';

/** Where the date of a task stands today. A task due today is not late yet. */
export function plazoDe(tarea: Pick<Tarea, 'fecha'>, today: Day): Plazo {
  if (tarea.fecha === null) return 'sin-fecha';
  const dias = diffDays(today, tarea.fecha);
  if (dias < 0) return 'vencida';
  if (dias === 0) return 'hoy';
  return dias < ESTA_SEMANA_DIAS ? 'semana' : 'despues';
}

/** Earliest date first; a task without date goes last; the same date by project and title. */
export function porFechaYProyecto(a: TareaAsignada, b: TareaAsignada): number {
  if (a.tarea.fecha !== b.tarea.fecha) {
    if (a.tarea.fecha === null) return 1;
    if (b.tarea.fecha === null) return -1;
    return a.tarea.fecha.localeCompare(b.tarea.fecha);
  }
  return a.proyecto.localeCompare(b.proyecto) || a.tarea.titulo.localeCompare(b.tarea.titulo);
}

/**
 * The open tasks of every person of the directory, across projects. A task is open until it is delivered, and a
 * proposed task (made from the template, not accepted yet) is nobody's task. The person is the one the project team
 * links to, or the one with the same name.
 */
export function tareasPorPersona(directorio: readonly PersonaDirectorio[], proyectos: readonly ProyectoDatos[]): Map<string, TareaAsignada[]> {
  const result = new Map<string, TareaAsignada[]>(directorio.map((persona) => [persona.id, []]));
  for (const proyecto of proyectos) {
    for (const tarea of proyecto.state.tareas) {
      if (tarea.estado === 'entregada' || tarea.propuesta || tarea.responsableId === null) continue;
      const miembro = proyecto.state.equipo.find((persona) => persona.id === tarea.responsableId);
      const persona = miembro ? directorioDe(miembro, directorio) : undefined;
      if (persona) result.get(persona.id)?.push({ projectId: proyecto.projectId, proyecto: proyecto.nombre, tarea });
    }
  }
  for (const tareas of result.values()) tareas.sort(porFechaYProyecto);
  return result;
}

export type CargaEquipo = {
  persona: PersonaDirectorio;
  abiertas: TareaAsignada[];
  vencidas: TareaAsignada[];
  /** Due today or in the next six days; late ones are not counted. */
  estaSemana: TareaAsignada[];
};

export function cargaEquipo(directorio: readonly PersonaDirectorio[], proyectos: readonly ProyectoDatos[], today: Day): CargaEquipo[] {
  const porPersona = tareasPorPersona(directorio, proyectos);
  return directorio.map((persona) => {
    const abiertas = porPersona.get(persona.id) ?? [];
    const plazos = abiertas.map((item) => plazoDe(item.tarea, today));
    return {
      persona,
      abiertas,
      vencidas: abiertas.filter((_, index) => plazos[index] === 'vencida'),
      estaSemana: abiertas.filter((_, index) => plazos[index] === 'hoy' || plazos[index] === 'semana'),
    };
  });
}

/** Only the people of the directory who match the filter of the screen. */
export type FiltroTipo = 'todos' | Tipo;

export function filtrarPorTipo<T extends { persona: PersonaDirectorio }>(cargas: readonly T[], filtro: FiltroTipo): T[] {
  return filtro === 'todos' ? [...cargas] : cargas.filter((carga) => carga.persona.tipo === filtro);
}

export type AlertaContrato = {
  persona: PersonaDirectorio;
  /** Last day of the contract. */
  termino: Day;
  /** The contract already ended. */
  terminado: boolean;
  /** The open tasks that fall after the end of the contract. */
  tareas: TareaAsignada[];
};

/**
 * Contractors with open tasks after the end of their contract: all of their open tasks once the contract ended, and
 * only the ones dated after the end while it still runs. Staff and contractors without an end date never alert.
 */
export function alertasContrato(cargas: readonly CargaEquipo[], today: Day): AlertaContrato[] {
  const alertas: AlertaContrato[] = [];
  for (const { persona, abiertas } of cargas) {
    if (persona.tipo !== 'contratista' || persona.contratoHasta === null) continue;
    const termino = persona.contratoHasta;
    const terminado = termino < today;
    const tareas = abiertas.filter((item) => terminado || (item.tarea.fecha !== null && item.tarea.fecha > termino));
    if (tareas.length > 0) alertas.push({ persona, termino, terminado, tareas });
  }
  return alertas.sort((a, b) => a.termino.localeCompare(b.termino));
}

/** The contract of a contractor, said in one line: «Vigente hasta…», «Terminó el…», «Parte el…». */
export function estadoContrato(persona: Pick<PersonaDirectorio, 'tipo' | 'contratoDesde' | 'contratoHasta'>, today: Day): 'vigente' | 'terminado' | 'por-iniciar' | 'sin-fechas' | null {
  if (persona.tipo !== 'contratista') return null;
  if (persona.contratoHasta !== null && persona.contratoHasta < today) return 'terminado';
  if (persona.contratoDesde !== null && persona.contratoDesde > today) return 'por-iniciar';
  return persona.contratoHasta === null && persona.contratoDesde === null ? 'sin-fechas' : 'vigente';
}
