import { progressText, summarizeRequest } from '../../cotizaciones/board';
import type { QuoteRequest } from '../../cotizaciones/model';
import { responsableVigente } from '../../entregables/model';
import { boletaSeriedad } from '../../boleta/model';
import { ESTADO_ENTREGABLE_LABEL, SOBRE_LABEL, SOBRES_ENTREGABLE, type Entregable } from '../../entregables/types';
import { addDays, diffDays, formatDayShort, relativeDay, type Day } from '../../resumen/days';
import { ESTADO_LABEL, type Boleta, type Fechas, type Persona, type Tarea } from '../types';
import { SIN_RESPONSABLE } from '../vistas';

/**
 * The cronograma of the tender: everything that expires before the cierre, from the four places where it lives
 * (key dates and tasks of Gestión, Entregables and the answer deadlines of Cotizaciones), placed on one line of time.
 * Pure: it reads the saved states and gives back lanes with their items already placed on a grid of days.
 */

/** With this many days left or fewer an open item is «por vencer». Same threshold as the alerts of Gestión. */
export const POR_VENCER_DIAS = 3;

export const ESTADOS_CRONO = ['vencido', 'por-vencer', 'en-curso', 'listo', 'entregado'] as const;
export type EstadoCrono = (typeof ESTADOS_CRONO)[number];

export const ESTADO_CRONO_LABEL: Record<EstadoCrono, string> = {
  vencido: 'Vencido',
  'por-vencer': 'Vence en 3 días o menos',
  'en-curso': 'En curso',
  listo: 'Listo',
  entregado: 'Entregado',
};

export type Fuente = 'hito' | 'tarea' | 'entregable' | 'cotizacion';

export const FUENTE_LABEL: Record<Fuente, string> = {
  hito: 'Fecha clave',
  tarea: 'Tarea',
  entregable: 'Entregable',
  cotizacion: 'Cotización',
};

const FUENTE_ORDEN: Record<Fuente, number> = { hito: 0, tarea: 1, entregable: 2, cotizacion: 3 };

export type Forma = 'rombo' | 'barra' | 'punto';

/** The pixel sizes the placement assumes, at the narrowest a day gets. A wider day only leaves more room. */
export const MIN_DIA_PX = 24;
export const MARCA_PX = 16;
const CARACTER_PX = 6.5;
export const ETIQUETA_MAX = 60;
const ETIQUETA_GAP_PX = 6;
/** A bar shorter than this cannot hold its title, so the title goes beside it. */
const BARRA_CON_TITULO_PX = 110;

/** The line never starts earlier than this many days before today: older items are pinned to the left edge. */
export const MAX_ATRAS_DIAS = 14;
/** Days of margin after the last date. */
export const COLA_DIAS = 3;
/** The shortest line, so a tender with everything in one day still has a readable axis. */
export const MIN_DIAS = 14;

export type Posicion = {
  /** Column of the day, from 0. Pinned to 0 when the date is earlier than the line. */
  col: number;
  /** First and last column of a bar. Equal for a point. */
  colDesde: number;
  colHasta: number;
  /** The sub-row inside its lane, from 0. Items that would overlap go to the next one. */
  fila: number;
  /** The date is earlier than the line starts: the item is pinned to the left edge. */
  recortado: boolean;
  /** Where the title goes: inside a bar long enough for it, otherwise at the right or the left of the mark. */
  etiqueta: 'dentro' | 'der' | 'izq';
};

export type ItemCrono = {
  /** Unique among sources: `tarea:<id>`. */
  id: string;
  fuente: Fuente;
  /** The id inside its own module. */
  refId: string;
  titulo: string;
  /** Second line: who, which envelope, how far along. */
  detalle: string;
  forma: Forma;
  estado: EstadoCrono;
  /** The state in words: its label, or «Ya pasó» for a key date that went by. */
  estadoTexto: string;
  /** «Vence en 3 días», «Venció ayer», «Listo». */
  plazoTexto: string;
  fecha: Day | null;
  /** The cierre of the tender is drawn heavier than the rest. */
  destacado: boolean;
  /** `null` while the item has no date: it cannot be placed on the line. */
  pos: Posicion | null;
};

export type Carril = {
  id: string;
  /** The module it comes from: «Gestión», «Entregables». */
  grupo: string;
  etiqueta: string;
  detalle: string;
  items: ItemCrono[];
  /** Sub-rows the lane needs; at least 1. */
  filas: number;
};

export type DiaTick = { col: number; day: Day; numero: number; lunes: boolean; finDeSemana: boolean };
export type SemanaTick = { col: number; label: string };

export type Cronograma = {
  inicio: Day;
  fin: Day;
  dias: number;
  ticks: DiaTick[];
  semanas: SemanaTick[];
  hoy: Day;
  hoyCol: number;
  cierre: Day | null;
  /** `null` when there is no cierre, or it is earlier than the line. */
  cierreCol: number | null;
  carriles: Carril[];
  /** The items that cannot be placed because they have no date. */
  sinFecha: ItemCrono[];
  /** Every item, the earliest first: the equivalent of the drawing. */
  todos: ItemCrono[];
  /** Per state, how many items. */
  cuentas: Record<EstadoCrono, number>;
  /** Nothing to draw: no key dates, no tasks, no deliverables and no requests. */
  vacio: boolean;
};

export type Entrada = {
  fechas: Fechas;
  /** The boletas de garantía: the key dates take the issue date of the one of the offer. */
  boletas: readonly Boleta[];
  equipo: readonly Persona[];
  tareas: readonly Tarea[];
  entregables: readonly Entregable[];
  solicitudes: readonly QuoteRequest[];
};

/** The state of an open item by its date; a closed one keeps the state it was closed with. */
export function estadoPorFecha(fecha: Day | null, today: Day, cerrado: 'listo' | 'entregado' | null = null): EstadoCrono {
  if (cerrado !== null) return cerrado;
  if (fecha === null) return 'en-curso';
  const left = diffDays(today, fecha);
  if (left < 0) return 'vencido';
  return left <= POR_VENCER_DIAS ? 'por-vencer' : 'en-curso';
}

/** «Vence en 3 días», «Venció ayer», «Listo». */
export function plazoTexto(estado: EstadoCrono, fecha: Day | null, today: Day): string {
  if (estado === 'entregado') return 'Entregado';
  if (estado === 'listo') return 'Listo';
  if (fecha === null) return 'Sin fecha';
  const left = diffDays(today, fecha);
  if (left === 0) return 'Vence hoy';
  if (left === 1) return 'Vence mañana';
  if (left === -1) return 'Venció ayer';
  return left > 0 ? `Vence en ${left} días` : `Venció hace ${-left} días`;
}

/** The key dates are not due: they come, or they passed. A passed one is shown as «listo». */
function estadoHito(fecha: Day, today: Day): EstadoCrono {
  return fecha < today ? 'listo' : estadoPorFecha(fecha, today);
}

function textoHito(fecha: Day, today: Day): string {
  const left = diffDays(today, fecha);
  if (left < 0) return left === -1 ? 'Fue ayer' : `Fue hace ${-left} días`;
  const text = relativeDay(today, fecha);
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** First and last day of the line: from the earliest of today and the dates up to the cierre, with a margin. */
export function rangoFechas(fechas: readonly Day[], today: Day, cierre: Day | null): { inicio: Day; fin: Day; dias: number } {
  const all = [today, ...fechas, ...(cierre ? [cierre] : [])].sort();
  const earliest = all[0];
  const latest = all[all.length - 1];
  const limite = addDays(today, -MAX_ATRAS_DIAS);
  const inicio = earliest < limite ? limite : earliest;
  const base = addDays(latest, COLA_DIAS);
  const minimo = addDays(inicio, MIN_DIAS - 1);
  const fin = base < minimo ? minimo : base;
  return { inicio, fin, dias: diffDays(inicio, fin) + 1 };
}

const dayOfWeek = (day: Day) => new Date(`${day}T00:00:00Z`).getUTCDay();

function armarEje(inicio: Day, dias: number): { ticks: DiaTick[]; semanas: SemanaTick[] } {
  const ticks: DiaTick[] = [];
  for (let col = 0; col < dias; col += 1) {
    const day = addDays(inicio, col);
    const weekday = dayOfWeek(day);
    ticks.push({ col, day, numero: Number(day.slice(8, 10)), lunes: weekday === 1, finDeSemana: weekday === 0 || weekday === 6 });
  }
  const mondays = ticks.filter((tick) => tick.lunes);
  const semanas = mondays.map((tick) => ({ col: tick.col, label: formatDayShort(tick.day) }));
  // The first partial week gets its own label only when there is room before the first Monday.
  if (mondays.length === 0 || mondays[0].col >= 3) semanas.unshift({ col: 0, label: formatDayShort(inicio) });
  return { ticks, semanas };
}

export const recortarTitulo = (titulo: string, max: number = ETIQUETA_MAX): string => (titulo.length > max ? `${titulo.slice(0, max - 1).trimEnd()}.` : titulo);

type Borrador = Omit<ItemCrono, 'pos'> & { carrilId: string };

/** The items of a lane without a date are placed nowhere; the others on the first sub-row where they do not overlap. */
function colocar(borradores: readonly Borrador[], today: Day, inicio: Day, dias: number): { items: ItemCrono[]; filas: number } {
  const colOf = (day: Day) => Math.min(Math.max(diffDays(inicio, day), 0), dias - 1);
  const hoyCol = colOf(today);

  type Previo = { borrador: Borrador; pos: Omit<Posicion, 'fila'>; ocupa: [number, number] };
  const previos: Previo[] = [];
  const sinFecha: ItemCrono[] = [];

  for (const borrador of borradores) {
    const { carrilId: _carril, ...rest } = borrador;
    if (borrador.fecha === null) {
      sinFecha.push({ ...rest, pos: null });
      continue;
    }
    const col = colOf(borrador.fecha);
    const recortado = diffDays(inicio, borrador.fecha) < 0;
    const colDesde = borrador.forma === 'barra' ? Math.min(col, hoyCol) : col;
    const colHasta = borrador.forma === 'barra' ? Math.max(col, hoyCol) : col;
    const labelPx = ETIQUETA_GAP_PX + Math.min(borrador.titulo.length, ETIQUETA_MAX) * CARACTER_PX;

    let ocupa: [number, number];
    let etiqueta: Posicion['etiqueta'] = 'der';
    if (borrador.forma === 'barra' && (colHasta - colDesde + 1) * MIN_DIA_PX >= BARRA_CON_TITULO_PX) {
      // The title goes inside the bar and is clipped to it.
      etiqueta = 'dentro';
      ocupa = [colDesde, colHasta + 1];
    } else if (borrador.forma === 'barra') {
      const cols = Math.ceil(labelPx / MIN_DIA_PX);
      if (colHasta + 1 + cols <= dias || (colDesde - cols < 0 && dias - colHasta - 1 >= colDesde)) {
        ocupa = [colDesde, Math.min(colHasta + 1 + cols, dias)];
      } else {
        etiqueta = 'izq';
        ocupa = [Math.max(colDesde - cols, 0), colHasta + 1];
      }
    } else {
      const cols = Math.ceil((MARCA_PX + labelPx) / MIN_DIA_PX);
      // Close to the right edge the title goes to the left of the mark.
      if (col + cols > dias && (col + 1 - cols >= 0 || col >= dias / 2)) {
        etiqueta = 'izq';
        ocupa = [Math.max(col + 1 - cols, 0), col + 1];
      } else {
        ocupa = [col, Math.min(col + cols, dias)];
      }
    }
    previos.push({ borrador, pos: { col, colDesde, colHasta, recortado, etiqueta }, ocupa });
  }

  // Earliest first, so the packing is stable and the same data always draws the same.
  previos.sort((a, b) => a.ocupa[0] - b.ocupa[0] || a.borrador.fecha!.localeCompare(b.borrador.fecha!) || a.borrador.titulo.localeCompare(b.borrador.titulo, 'es'));
  const finales: number[] = [];
  const items: ItemCrono[] = [];
  for (const previo of previos) {
    let fila = finales.findIndex((fin) => fin <= previo.ocupa[0]);
    if (fila === -1) {
      fila = finales.length;
      finales.push(0);
    }
    finales[fila] = previo.ocupa[1];
    const { carrilId: _carril, ...rest } = previo.borrador;
    items.push({ ...rest, pos: { ...previo.pos, fila } });
  }
  return { items: [...items.sort(porFechaYFuente), ...sinFecha.sort(porFechaYFuente)], filas: Math.max(finales.length, 1) };
}

/** The earliest date first; an item without date goes last. Ties by source and then by title. */
export function porFechaYFuente(a: Pick<ItemCrono, 'fecha' | 'fuente' | 'titulo'>, b: Pick<ItemCrono, 'fecha' | 'fuente' | 'titulo'>): number {
  if (a.fecha !== b.fecha) {
    if (a.fecha === null) return 1;
    if (b.fecha === null) return -1;
    return a.fecha.localeCompare(b.fecha);
  }
  return FUENTE_ORDEN[a.fuente] - FUENTE_ORDEN[b.fuente] || a.titulo.localeCompare(b.titulo, 'es');
}

type Datos = Omit<Borrador, 'plazoTexto' | 'estado' | 'estadoTexto'> & { estado: EstadoCrono; plazoTextoFijo?: string };

/**
 * Builds the cronograma. `filtro` is empty for everyone, `SIN_RESPONSABLE` for what nobody is in charge of, or a person id.
 * The filter narrows the tasks and the deliverables, which have a responsable; the key dates and the requests of
 * Cotizaciones have none, so they stay.
 */
export function armarCronograma(entrada: Entrada, today: Day, filtro = ''): Cronograma {
  const { fechas, boletas, equipo, tareas, entregables, solicitudes } = entrada;
  const nombre = (id: string | null) => equipo.find((persona) => persona.id === id)?.nombre ?? null;
  const conocida = new Set(equipo.map((persona) => persona.id));
  const delFiltro = (responsableId: string | null) => {
    const vigente = responsableId !== null && conocida.has(responsableId) ? responsableId : null;
    if (filtro === '') return true;
    return filtro === SIN_RESPONSABLE ? vigente === null : vigente === filtro;
  };

  const datos: Datos[] = [];
  const add = (dato: Datos) => datos.push(dato);

  // Key dates.
  const hitos: { id: string; label: string; day: Day | null; destacado?: boolean }[] = [
    { id: 'visita', label: 'Visita a terreno', day: fechas.visita },
    { id: 'consultas', label: 'Cierre de consultas', day: fechas.consultas },
    { id: 'respuestas', label: 'Respuestas del mandante', day: fechas.respuestas },
    { id: 'boleta', label: 'Emisión de la boleta', day: boletaSeriedad(boletas)?.emision ?? null },
    { id: 'cierre', label: 'Cierre de la licitación', day: fechas.cierre, destacado: true },
  ];
  for (const hito of hitos) {
    if (hito.day === null) continue;
    add({
      id: `hito:${hito.id}`,
      fuente: 'hito',
      refId: hito.id,
      titulo: hito.label,
      detalle: 'Fecha clave de la licitación',
      forma: 'rombo',
      estado: estadoHito(hito.day, today),
      plazoTextoFijo: textoHito(hito.day, today),
      fecha: hito.day,
      destacado: hito.destacado === true,
      carrilId: 'hitos',
    });
  }

  // Tasks.
  for (const tarea of tareas) {
    if (!delFiltro(tarea.responsableId)) continue;
    const cerrada = tarea.estado === 'entregada';
    const estado = estadoPorFecha(tarea.fecha, today, cerrada ? 'entregado' : null);
    const open = !cerrada && tarea.fecha !== null;
    add({
      id: `tarea:${tarea.id}`,
      fuente: 'tarea',
      refId: tarea.id,
      titulo: tarea.titulo,
      detalle: `${ESTADO_LABEL[tarea.estado]} · Sobre ${tarea.sobre.toLowerCase()}`,
      forma: open && tarea.fecha !== today ? 'barra' : 'punto',
      estado,
      fecha: tarea.fecha,
      destacado: false,
      carrilId: tarea.responsableId !== null && conocida.has(tarea.responsableId) ? `persona:${tarea.responsableId}` : 'sin-responsable',
    });
  }

  // Deliverables, in a lane per envelope.
  for (const item of entregables) {
    if (!delFiltro(responsableVigente(item, equipo))) continue;
    const cerrado = item.estado === 'listo' || item.estado === 'entregado' ? item.estado : null;
    const responsable = nombre(responsableVigente(item, equipo));
    add({
      id: `entregable:${item.id}`,
      fuente: 'entregable',
      refId: item.id,
      titulo: item.nombre,
      detalle: `${ESTADO_ENTREGABLE_LABEL[item.estado]} · ${responsable ?? 'Sin responsable'}`,
      forma: 'punto',
      estado: estadoPorFecha(item.vencimiento, today, cerrado),
      fecha: item.vencimiento,
      destacado: false,
      carrilId: `entregables:${item.sobre}`,
    });
  }

  // Requests for quotes: the day the answers are due. A request with a price for every item is «listo».
  for (const solicitud of solicitudes) {
    const board = summarizeRequest(solicitud, today);
    const completa = board.totalItems > 0 && board.missing.length === 0;
    add({
      id: `cotizacion:${solicitud.id}`,
      fuente: 'cotizacion',
      refId: solicitud.id,
      titulo: solicitud.name,
      detalle: `Plazo de respuesta · ${progressText(board)}`,
      forma: 'punto',
      estado: estadoPorFecha(solicitud.responseDeadline, today, completa ? 'listo' : null),
      fecha: solicitud.responseDeadline,
      destacado: false,
      carrilId: 'cotizaciones',
    });
  }

  const fechasConocidas = datos.flatMap((dato) => (dato.fecha === null ? [] : [dato.fecha]));
  const { inicio, fin, dias } = rangoFechas(fechasConocidas, today, fechas.cierre);
  const borradores: Borrador[] = datos.map(({ plazoTextoFijo, ...dato }) => ({
    ...dato,
    estadoTexto: dato.fuente === 'hito' && dato.estado === 'listo' ? 'Ya pasó' : ESTADO_CRONO_LABEL[dato.estado],
    plazoTexto: plazoTextoFijo ?? plazoTexto(dato.estado, dato.fecha, today),
  }));

  const definiciones: { id: string; grupo: string; etiqueta: string; detalle: string; siempre?: boolean }[] = [
    { id: 'hitos', grupo: 'Gestión', etiqueta: 'Fechas clave', detalle: 'De la licitación' },
    ...equipo.map((persona) => ({ id: `persona:${persona.id}`, grupo: 'Gestión', etiqueta: persona.nombre || 'Sin nombre', detalle: persona.area === '' ? 'Tareas' : `Tareas · ${persona.area}` })),
    { id: 'sin-responsable', grupo: 'Gestión', etiqueta: 'Sin responsable', detalle: 'Tareas sin persona asignada' },
    ...SOBRES_ENTREGABLE.map((sobre) => ({ id: `entregables:${sobre}`, grupo: 'Entregables', etiqueta: SOBRE_LABEL[sobre], detalle: 'Vencimiento de cada entregable' })),
    { id: 'cotizaciones', grupo: 'Cotizaciones', etiqueta: 'Respuestas de proveedores', detalle: 'Plazo de cada solicitud de cotización' },
  ];

  const carriles: Carril[] = [];
  const sinFecha: ItemCrono[] = [];
  for (const definicion of definiciones) {
    const own = borradores.filter((borrador) => borrador.carrilId === definicion.id);
    if (own.length === 0) continue;
    const { items, filas } = colocar(own, today, inicio, dias);
    sinFecha.push(...items.filter((item) => item.pos === null));
    carriles.push({ id: definicion.id, grupo: definicion.grupo, etiqueta: definicion.etiqueta, detalle: definicion.detalle, items, filas });
  }

  const todos = carriles.flatMap((carril) => carril.items).sort(porFechaYFuente);
  const cuentas = Object.fromEntries(ESTADOS_CRONO.map((estado) => [estado, todos.filter((item) => item.estado === estado).length])) as Record<EstadoCrono, number>;
  const { ticks, semanas } = armarEje(inicio, dias);
  const cierreDias = fechas.cierre === null ? null : diffDays(inicio, fechas.cierre);

  return {
    inicio,
    fin,
    dias,
    ticks,
    semanas,
    hoy: today,
    hoyCol: Math.min(Math.max(diffDays(inicio, today), 0), dias - 1),
    cierre: fechas.cierre,
    cierreCol: cierreDias !== null && cierreDias >= 0 && cierreDias < dias ? cierreDias : null,
    carriles,
    sinFecha: sinFecha.sort(porFechaYFuente),
    todos,
    cuentas,
    vacio: todos.length === 0,
  };
}

/** The state for a tooltip or a screen reader: «Vencido: venció ayer», and just «Listo» when there is no more to say. */
export function describirEstado(item: Pick<ItemCrono, 'estadoTexto' | 'plazoTexto' | 'estado'>): string {
  const cerrado = item.estado === 'listo' || item.estado === 'entregado';
  return cerrado && item.estadoTexto !== 'Ya pasó' ? item.estadoTexto : `${item.estadoTexto}: ${item.plazoTexto.toLowerCase()}`;
}

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

/** The sentence for `aria-label` of the drawing: the span, how many items and in which state, and the cierre. */
export function resumenTexto(crono: Cronograma): string {
  if (crono.vacio) return 'Cronograma sin elementos.';
  const parts = ESTADOS_CRONO.flatMap((estado) => (crono.cuentas[estado] > 0 ? [`${crono.cuentas[estado]} ${ESTADO_CRONO_LABEL[estado].toLowerCase()}`] : []));
  const cierre = crono.cierre === null ? 'No hay fecha de cierre.' : `El cierre de la licitación es el ${formatDayShort(crono.cierre)}.`;
  return `Cronograma del ${formatDayShort(crono.inicio)} al ${formatDayShort(crono.fin)}: ${plural(crono.todos.length, 'elemento', 'elementos')} (${parts.join(', ')}). ${cierre}`;
}
