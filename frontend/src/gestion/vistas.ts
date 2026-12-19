import { boletaSeriedad } from '../boleta/model';
import { addDays, diffDays, formatDay, type Day } from './dates';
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

export type LineaClave = {
  id: 'hoy' | 'visita' | 'consultas' | 'respuestas' | 'emision' | 'cierre';
  label: string;
  day: Day;
  /** Grid column: 1 is the label column, the first day is 2. */
  col: number;
};

export type Marca = {
  tarea: Tarea & { fecha: Day };
  row: number;
  col: number;
  /** The bar between today and the due date, for a task that is still open. */
  desde: number;
  hasta: number;
  atrasada: boolean;
};

export type Tick = { col: number; span: number; label: string };

export type Cronograma = {
  inicio: Day;
  fin: Day;
  dias: number;
  /** Header row plus one row per task with a date. */
  filas: number;
  lineas: LineaClave[];
  marcas: Marca[];
  ticks: Tick[];
  /** Tasks that cannot be placed on the line of time. */
  sinFecha: Tarea[];
};

const LINE_ORDER: LineaClave['id'][] = ['hoy', 'visita', 'consultas', 'respuestas', 'emision', 'cierre'];

/** The timeline until the cierre: every date of the process and of the tasks, placed on a grid of days. */
export function armarCronograma(state: GestionState, today: Day): Cronograma {
  const { fechas } = state;
  const claves: { id: LineaClave['id']; label: string; day: Day | null }[] = [
    { id: 'hoy', label: 'Hoy', day: today },
    { id: 'visita', label: 'Visita a terreno', day: fechas.visita },
    { id: 'consultas', label: 'Cierre de consultas', day: fechas.consultas },
    { id: 'respuestas', label: 'Respuestas', day: fechas.respuestas },
    { id: 'emision', label: 'Emisión de la boleta', day: boletaSeriedad(state.boletas)?.emision ?? null },
    { id: 'cierre', label: 'Cierre de la licitación', day: fechas.cierre },
  ];
  const conFecha = state.tareas.filter((tarea): tarea is Tarea & { fecha: Day } => tarea.fecha !== null).sort(porFecha);
  const sinFecha = state.tareas.filter((tarea) => tarea.fecha === null);

  const todas = [...claves.flatMap((clave) => (clave.day ? [clave.day] : [])), ...conFecha.map((tarea) => tarea.fecha)].sort();
  const inicio = todas[0] ?? today;
  const fin = todas[todas.length - 1] ?? today;
  const dias = diffDays(inicio, fin) + 1;
  const colOf = (day: Day) => diffDays(inicio, day) + 2;

  const lineas = LINE_ORDER.flatMap((id): LineaClave[] => {
    const clave = claves.find((item) => item.id === id);
    return clave?.day ? [{ id, label: clave.label, day: clave.day, col: colOf(clave.day) }] : [];
  });

  const marcas = conFecha.map((tarea, index): Marca => {
    const col = colOf(tarea.fecha);
    const hoy = colOf(today);
    return { tarea, row: index + 2, col, desde: Math.min(col, hoy), hasta: Math.max(col, hoy), atrasada: abierta(tarea) && tarea.fecha < today };
  });

  // A label every day for a short span, then every week or two, so the header never turns into a wall of text.
  const step = dias <= 16 ? 1 : dias <= 60 ? 7 : 14;
  const ticks: Tick[] = [];
  for (let offset = 0; offset < dias; offset += step) {
    const day = addDays(inicio, offset);
    ticks.push({ col: offset + 2, span: Math.min(step, dias - offset), label: formatDay(day).slice(0, 5) });
  }

  return { inicio, fin, dias, filas: conFecha.length + 1, lineas, marcas, ticks, sinFecha };
}
