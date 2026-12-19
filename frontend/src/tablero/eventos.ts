import { paths } from '../app/paths';
import { estaCerrado, responsableVigente } from '../entregables/model';
import { ESTADO_ENTREGABLE_LABEL, SOBRE_LABEL } from '../entregables/types';
import { boletaSeriedad } from '../boleta/model';
import { addDays, type Day } from '../gestion/dates';
import { ESTADO_LABEL } from '../gestion/types';
import { boletaSeriedad } from '../boleta/model';
import { HITOS } from '../resumen/upcoming';
import { parseGestion } from '../resumen/sources/gestion';
import { diaDeSemana, domingoDe, lunesDe, personaPasa } from './tareas';
import type { EventKind, Filtro, Snapshot, TableroEvent } from './types';

/** The order of the events inside one day: the cierre first, then the dates of the tender, deliverables, quotes and tasks. */
const KIND_ORDER: Record<EventKind, number> = { cierre: 0, hito: 1, entregable: 2, cotizacion: 3, tarea: 4 };

function eventosDeProyecto(snapshot: Snapshot, filtro: Pick<Filtro, 'mias' | 'persona'>, me: string | null): TableroEvent[] {
  const { project, gestion, entregables, cotizaciones } = snapshot;
  const base = { projectId: project.id, projectName: project.name };
  const out: TableroEvent[] = [];

  for (const tarea of gestion.tareas) {
    if (tarea.fecha === null) continue;
    const persona = gestion.equipo.find((item) => item.id === tarea.responsableId);
    const nombre = persona?.nombre.trim() || null;
    if (!personaPasa(nombre, filtro, me)) continue;
    out.push({
      ...base,
      id: `tarea:${project.id}:${tarea.id}`,
      kind: 'tarea',
      day: tarea.fecha,
      title: tarea.titulo.trim() || 'Tarea sin título',
      to: paths.gestionTarea(project.id, tarea.id),
      lines: [`Responsable: ${nombre ?? 'sin responsable'}`, `Estado: ${ESTADO_LABEL[tarea.estado]}`, `Sobre: ${tarea.sobre}`],
      done: tarea.estado === 'entregada',
    });
  }

  // The dates of the tender. They belong to the project, not to a person, so «Mías» and the person filter leave them.
  const fechas = parseGestion(gestion)?.fechas;
  if (fechas) {
    for (const [key, label] of HITOS) {
      const day = fechas[key];
      if (day === null) continue;
      out.push({
        ...base,
        id: `${key === 'cierre' ? 'cierre' : 'hito'}:${project.id}:${key}`,
        kind: key === 'cierre' ? 'cierre' : 'hito',
        day,
        title: label,
        to: paths.gestion(project.id),
        lines: ['Fecha de la licitación, según Gestión'],
        done: false,
      });
    }
    const emision = boletaSeriedad(gestion.boletas)?.emision ?? null;
    if (emision !== null) {
      out.push({
        ...base,
        id: `hito:${project.id}:boletaEmision`,
        kind: 'hito',
        day: emision,
        title: 'Emisión de la boleta de garantía',
        to: paths.gestion(project.id),
        lines: ['Fecha de la licitación, según Gestión'],
        done: false,
      });
    }
  }

  for (const item of entregables?.items ?? []) {
    if (item.vencimiento === null) continue;
    const vigente = responsableVigente(item, gestion.equipo);
    const nombre = vigente === null ? null : (gestion.equipo.find((persona) => persona.id === vigente)?.nombre.trim() ?? null);
    if (!personaPasa(nombre, filtro, me)) continue;
    out.push({
      ...base,
      id: `entregable:${project.id}:${item.id}`,
      kind: 'entregable',
      day: item.vencimiento,
      title: item.nombre,
      to: paths.entregables(project.id),
      lines: [SOBRE_LABEL[item.sobre], `Estado: ${ESTADO_ENTREGABLE_LABEL[item.estado]}`, `Responsable: ${nombre ?? 'sin responsable'}`],
      done: estaCerrado(item),
    });
  }

  // `closingDate` of a request is the cierre of the tender: it is already there, so it is not repeated.
  for (const request of cotizaciones?.requests ?? []) {
    const name = request.name.trim() || 'Cotización';
    out.push(
      {
        ...base,
        id: `cotizacion:${project.id}:${request.id}:confirmar`,
        kind: 'cotizacion',
        day: request.confirmBy,
        title: `Confirmar: ${name}`,
        to: paths.cotizaciones(project.id),
        lines: ['Último día para que los invitados confirmen que participan'],
        done: false,
      },
      {
        ...base,
        id: `cotizacion:${project.id}:${request.id}:precios`,
        kind: 'cotizacion',
        day: request.responseDeadline,
        title: `Precios: ${name}`,
        to: paths.cotizaciones(project.id),
        lines: ['Último día para que los invitados envíen sus precios'],
        done: false,
      },
    );
  }

  return out;
}

export function ordenarEventos(events: readonly TableroEvent[]): TableroEvent[] {
  return [...events].sort(
    (a, b) => a.day.localeCompare(b.day) || KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || a.projectName.localeCompare(b.projectName, 'es') || a.title.localeCompare(b.title, 'es') || a.id.localeCompare(b.id),
  );
}

/**
 * Every date of the projects in one list: tasks, the key dates of the tender (the cierre apart), the expiry of the
 * deliverables and the deadlines of the quotes. The filter of project, person and «Mías» applies as in the list; the
 * key dates and the quotes have no person, so only the project filter reaches them.
 */
export function eventosDe(snapshots: readonly Snapshot[], filtro: Pick<Filtro, 'mias' | 'projectId' | 'persona'>, me: string | null): TableroEvent[] {
  const elegidos = filtro.projectId === '' ? snapshots : snapshots.filter((snapshot) => snapshot.project.id === filtro.projectId);
  return ordenarEventos(elegidos.flatMap((snapshot) => eventosDeProyecto(snapshot, filtro, me)));
}

/** The first day of the month of `day`. */
export const primeroDelMes = (day: Day): Day => `${day.slice(0, 7)}-01`;

/** The first day of the month `delta` months after (or before) the one of `day`. */
export function sumarMeses(day: Day, delta: number): Day {
  const year = Number(day.slice(0, 4));
  const month = Number(day.slice(5, 7)) - 1 + delta;
  const date = new Date(Date.UTC(year, month, 1));
  return `${String(date.getUTCFullYear()).padStart(4, '0')}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-01`;
}

/** The weeks that cover the month of `day`, Monday first, each with its seven days (the edges belong to the neighbour months). */
export function semanasDelMes(day: Day): Day[][] {
  const primero = primeroDelMes(day);
  const ultimo = addDays(sumarMeses(primero, 1), -1);
  const semanas: Day[][] = [];
  for (let lunes = lunesDe(primero); lunes <= domingoDe(ultimo); lunes = addDays(lunes, 7)) {
    semanas.push(Array.from({ length: 7 }, (_, index) => addDays(lunes, index)));
  }
  return semanas;
}

/** The events whose day is inside the weeks shown, which is what the calendar shows and what «Descargar .ics» saves. */
export function eventosDelMes(events: readonly TableroEvent[], day: Day): TableroEvent[] {
  const semanas = semanasDelMes(day);
  const desde = semanas[0][0];
  const hasta = semanas[semanas.length - 1][6];
  return events.filter((event) => event.day >= desde && event.day <= hasta);
}

export function eventosPorDia(events: readonly TableroEvent[]): Map<Day, TableroEvent[]> {
  const byDay = new Map<Day, TableroEvent[]>();
  for (const event of events) byDay.set(event.day, [...(byDay.get(event.day) ?? []), event]);
  return byDay;
}

const monthFormat = new Intl.DateTimeFormat('es-CL', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const dayFormat = new Intl.DateTimeFormat('es-CL', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
const upper = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** "Diciembre de 2026". */
export const tituloDelMes = (day: Day): string => upper(monthFormat.format(new Date(`${primeroDelMes(day)}T00:00:00Z`)));

/** "Sábado 19 de diciembre". */
export const tituloDelDia = (day: Day): string => upper(dayFormat.format(new Date(`${day}T00:00:00Z`)).replace(',', ''));

export const DIAS_CORTOS = ['lun', 'mar', 'mié', 'jue', 'vie', 'sáb', 'dom'] as const;
export const DIAS_LARGOS = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'] as const;

export const esFinDeSemana = (day: Day): boolean => diaDeSemana(day) >= 5;
