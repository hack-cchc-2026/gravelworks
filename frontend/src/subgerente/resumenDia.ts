import { paths } from '../app/paths';
import { addDays, diffDays, formatDay, relativeDay, type Day } from '../gestion/dates';
import { construirIcs } from '../tablero/ics';
import type { TableroEvent } from '../tablero/types';
import { clp } from './borradores';
import type { Hecha, ItemAgenda } from './estado';
import { PRIORIDAD_LABEL } from './prioridad';
import { AREA_LABEL, type Accion } from './types';

export const DIAS_PROXIMOS = 7;

export type Venidero = { id: string; dia: Day; titulo: string; proyecto: string; to: string | null };

/** Lo que viene en los próximos 7 días: las fechas de los módulos y lo que el subgerente agendó, sin repetir. */
export function loQueViene(eventos: readonly TableroEvent[], agenda: readonly ItemAgenda[], hoy: Day, dias = DIAS_PROXIMOS): Venidero[] {
  const limite = addDays(hoy, dias);
  const lista: Venidero[] = [
    ...eventos.filter((evento) => !evento.done).map((evento) => ({ id: evento.id, dia: evento.day, titulo: evento.title, proyecto: evento.projectName, to: evento.to })),
    ...agenda.map((item) => ({ id: item.id, dia: item.dia, titulo: item.titulo, proyecto: item.proyecto.nombre, to: paths.gestion(item.proyecto.id) })),
  ].filter((item) => item.dia >= hoy && item.dia <= limite);
  const vistos = new Set<string>();
  return lista
    .sort((a, b) => (a.dia === b.dia ? a.titulo.localeCompare(b.titulo) : a.dia < b.dia ? -1 : 1))
    .filter((item) => {
      const clave = `${item.dia}|${item.titulo}|${item.proyecto}`;
      if (vistos.has(clave)) return false;
      vistos.add(clave);
      return true;
    });
}

/** El resumen del día como texto: lo que hice solo, lo que necesito aprobar y lo que viene. */
export function textoResumenDelDia(input: { hoy: Day; pendientes: readonly Accion[]; hechasSolo: readonly Hecha[]; venideros: readonly Venidero[] }): string {
  const { hoy, pendientes, hechasSolo, venideros } = input;
  const lineas = [`Resumen del día, ${formatDay(hoy)}`, ''];
  if (hechasSolo.length > 0) {
    lineas.push('Lo que hice solo:', ...hechasSolo.map((hecha) => `- ${hecha.titulo} (${hecha.proyecto.nombre})`), '');
  }
  lineas.push(pendientes.length === 0 ? 'No tengo nada pendiente de tu aprobación.' : `Necesito tu aprobación (${pendientes.length}):`);
  for (const accion of pendientes) {
    const monto = accion.impacto?.monto;
    lineas.push(`- [${PRIORIDAD_LABEL[accion.prioridad]}] ${accion.titulo} (${accion.proyecto.nombre}, ${AREA_LABEL[accion.area].toLowerCase()})`, `  ${accion.porque}${monto !== undefined ? ` Impacto: ${clp(monto)}.` : ''}${accion.vence ? ` Plazo: ${formatDay(accion.vence)}.` : ''}`);
  }
  if (venideros.length > 0) {
    lineas.push('', 'Lo que viene esta semana:', ...venideros.map((item) => `- ${formatDay(item.dia)} (${relativeDay(hoy, item.dia)}): ${item.titulo} (${item.proyecto})`));
  }
  return lineas.join('\n');
}

export const asuntoResumen = (hoy: Day): string => `Resumen del día de tu subgerente, ${formatDay(hoy)}`;

/** El .ics: las fechas de los módulos, lo que se agendó y el plazo de cada acción pendiente. */
export function icsDelSubgerente(input: { eventos: readonly TableroEvent[]; agenda: readonly ItemAgenda[]; pendientes: readonly Accion[]; ahora: Date }): string {
  const delSubgerente: TableroEvent[] = [
    ...input.agenda.map((item): TableroEvent => ({ id: item.id, kind: 'hito', day: item.dia, title: item.titulo, projectId: item.proyecto.id, projectName: item.proyecto.nombre, to: paths.gestion(item.proyecto.id), lines: item.descripcion ? [item.descripcion] : [], done: false })),
    ...input.pendientes
      .filter((accion) => accion.vence !== undefined)
      .map((accion): TableroEvent => ({
        id: `subgerente:${accion.id}`,
        kind: 'hito',
        day: accion.vence as Day,
        title: accion.titulo,
        projectId: accion.proyecto.id,
        projectName: accion.proyecto.nombre,
        to: accion.ver ?? paths.resumen(accion.proyecto.id),
        lines: [accion.porque],
        done: false,
      })),
  ];
  const todos = [...input.eventos, ...delSubgerente];
  const unicos = new Map(todos.map((evento) => [evento.id, evento]));
  return construirIcs([...unicos.values()], { now: input.ahora, nombre: 'Tu subgerente (GravelWorks)' });
}

/** Días hasta el plazo, para decir «en 3 días» o «vencida». */
export const diasAlPlazo = (hoy: Day, vence: Day | undefined): number | null => (vence === undefined ? null : diffDays(hoy, vence));
