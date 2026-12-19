import { diffDays, type Day } from './dates';
import { POR_VENCER_DIAS } from './alertas';
import { SOBRES, type GestionState, type Persona, type Sobre, type Tarea } from './types';

/** Filter value that matches the tasks nobody is in charge of. */
export const SIN_RESPONSABLE = '__sin-responsable';

export type Filtro = {
  /** Empty means every area. */
  area: string;
  /** Empty means everyone; `SIN_RESPONSABLE` means nobody; otherwise a person id. */
  responsable: string;
};

export const SIN_FILTRO: Filtro = { area: '', responsable: '' };

export function filtrar(tareas: readonly Tarea[], filtro: Filtro): Tarea[] {
  return tareas.filter((tarea) => {
    if (filtro.area !== '' && tarea.area !== filtro.area) return false;
    if (filtro.responsable === '') return true;
    return filtro.responsable === SIN_RESPONSABLE ? tarea.responsableId === null : tarea.responsableId === filtro.responsable;
  });
}

/** Earliest date first; a task without date goes last, in the order it was created. */
export function porFecha(a: Tarea, b: Tarea): number {
  if (a.fecha === b.fecha) return 0;
  if (a.fecha === null) return 1;
  if (b.fecha === null) return -1;
  return a.fecha.localeCompare(b.fecha);
}

export type GrupoSobre = { sobre: Sobre; tareas: Tarea[] };

/** The tasks of each envelope, in the usual order of the envelopes. An envelope with no tasks is left out. */
export function agruparPorSobre(tareas: readonly Tarea[]): GrupoSobre[] {
  return SOBRES.map((sobre) => ({ sobre, tareas: tareas.filter((tarea) => tarea.sobre === sobre).sort(porFecha) })).filter((grupo) => grupo.tareas.length > 0);
}

const abierta = (tarea: Tarea) => tarea.estado !== 'entregada';

export type CargaPersona = {
  /** `null` is the group of tasks without a responsable. */
  persona: Persona | null;
  total: number;
  entregadas: number;
  abiertas: number;
  vencidas: number;
  /** Open and due in `POR_VENCER_DIAS` days or fewer, late ones not counted. */
  porVencer: number;
  /** The open tasks, the earliest first: the ones that need the person. */
  pendientes: Tarea[];
};

/** How many tasks each person has and which ones are due. People with no tasks are listed too. */
export function cargaPorPersona(state: GestionState, today: Day): CargaPersona[] {
  const build = (persona: Persona | null, tareas: Tarea[]): CargaPersona => {
    const abiertas = tareas.filter(abierta);
    return {
      persona,
      total: tareas.length,
      entregadas: tareas.length - abiertas.length,
      abiertas: abiertas.length,
      vencidas: abiertas.filter((tarea) => tarea.fecha !== null && tarea.fecha < today).length,
      porVencer: abiertas.filter((tarea) => tarea.fecha !== null && tarea.fecha >= today && diffDays(today, tarea.fecha) <= POR_VENCER_DIAS).length,
      pendientes: [...abiertas].sort(porFecha),
    };
  };
  const personas = state.equipo.map((persona) => build(persona, state.tareas.filter((tarea) => tarea.responsableId === persona.id)));
  // A task whose person was removed, or never assigned, still has to show up somewhere.
  const known = new Set(state.equipo.map((persona) => persona.id));
  const huerfanas = state.tareas.filter((tarea) => tarea.responsableId === null || !known.has(tarea.responsableId));
  return huerfanas.length > 0 ? [...personas, build(null, huerfanas)] : personas;
}
