import type { RevisionStatus } from '../api/cubicacion';
import { alertasBoletas } from '../boleta/alertas';
import { avanceBoleta, estaCerrada, extensionesPendientes, nombreBoleta, vigencia } from '../boleta/model';
import { formatDay } from '../gestion/dates';
import { AREAS, BOLETA_ESTADO_LABEL, type Boleta } from '../gestion/types';
import type { ItemRow } from '../itemizado/rows';
import { hasLine } from '../cotizaciones/fromMaterialLines';
import type { QuoteItem } from '../cotizaciones/model';
import type { MaterialListLine } from '../materiales/materialLines';
import type { Prices } from '../itemizado/prices';
import { plural } from '../lib/format';
import { todayDay, type Day } from './days';
import { resumenLinks } from './links';
import { readSnapshot } from './snapshot';
import { aclaracionesSource, type AclaracionesData } from './sources/aclaraciones';
import { consultasSource, type ConsultasData } from './sources/consultas';
import { cotizacionesConPrecio, cotizacionesSource, inviteesSinRespuesta, quotedKeysOf, type CotizacionesData } from './sources/cotizaciones';
import { entregablesSource, type EntregablesData } from './sources/entregables';
import { gestionSource, isEntregada, type GestionData } from './sources/gestion';
import { apuKeysOf } from './sources/presupuesto';
import { gastosSource, notasSource, similaresSource, type FrenteData } from './sources/modulos';
import { makeBar, percentOf, type Bar } from './types';

// «Avance del estudio»: how far each front of the study of the tender is, and how far each area of the proposal is.
// All of it is pure: it takes what the modules already counted and counts again. A front with nothing says «Sin iniciar»
// and never shows a 0 %. `avanceDelEstudio` at the end is the one that reads the saved modules of a project.

export type FrenteId = 'cubicaciones' | 'materiales' | 'precios' | 'estudio-precios' | 'cotizaciones' | 'gantt' | 'preguntas' | 'gastos' | 'notas' | 'boleta';

export type AreaId = 'estudios' | 'oficina' | 'adquisiciones' | 'contabilidad' | 'legal' | 'prevencion' | 'calidad' | 'terreno' | 'especialidades';

export type Tono = 'ok' | 'warning' | 'danger';

export type Fila = {
  /** `avance` has something counted; `sin-iniciar` has not. */
  estado: 'avance' | 'sin-iniciar';
  /** 1 to 100 while `estado` is `avance` and the front is a count; `null` otherwise. Rounded down: 100 only when all is done. */
  percent: number | null;
  /** The figure that holds it, in one line. */
  detail: string;
};

export type AvanceFrente = Fila & {
  id: FrenteId;
  label: string;
  /** The tab where it is worked on. */
  to: string;
  /** For the fronts that show a state and not a share (the boleta): the state, and how serious what it says is. */
  badge: { text: string; tone: Tono } | null;
  /** 0 to 1, with a front that has nothing as 0. Only the total uses it. */
  fraction: number;
};

export type AvanceArea = Omit<Fila, 'estado'> & {
  id: AreaId;
  label: string;
  /** `no-aplica`: nothing of the bases belongs to this area. It is never a 0 %. */
  estado: Fila['estado'] | 'no-aplica';
};

export type AvanceDelEstudio = {
  /** 1 to 100: the mean of the fronts, those without data counting as nothing done. `null` while no front has begun. */
  total: number | null;
  porFrente: AvanceFrente[];
  porArea: AvanceArea[];
};

export const AREA_LABEL: Record<AreaId, string> = {
  estudios: 'Estudios y presupuesto',
  oficina: 'Oficina técnica',
  adquisiciones: 'Adquisiciones y subcontratos',
  contabilidad: 'Contabilidad y finanzas',
  legal: 'Legal y administración',
  prevencion: 'Prevención de riesgos',
  calidad: 'Calidad',
  terreno: 'Terreno (visita)',
  especialidades: 'Especialidades (arquitectura, cálculo e instalaciones)',
};

export const AREA_ORDER: readonly AreaId[] = ['estudios', 'oficina', 'adquisiciones', 'contabilidad', 'legal', 'prevencion', 'calidad', 'terreno', 'especialidades'];

export const SIN_INICIAR = 'Sin iniciar';
export const NO_APLICA = 'No aplica en estas bases';

/** The area of the proposal for each area that Gestión offers, so a name is written once. `null` is an area with no front of its own. */
const AREA_DE_GESTION: Record<(typeof AREAS)[number], AreaId | null> = {
  Estudios: 'estudios',
  'Oficina técnica': 'oficina',
  Adquisiciones: 'adquisiciones',
  'Contabilidad y finanzas': 'contabilidad',
  Legal: 'legal',
  'Recursos humanos': 'legal',
  Gerencia: null,
};

const plain = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** The words of an area that a person wrote by hand, in the order they are tried. */
const PALABRAS: readonly [AreaId, readonly string[]][] = [
  ['prevencion', ['prevencion', 'riesgo', 'seguridad']],
  ['calidad', ['calidad']],
  ['terreno', ['terreno', 'visita']],
  ['especialidades', ['arquitectura', 'calculo', 'estructura', 'instalacion', 'especialidad', 'electric', 'sanitari', 'climatiz']],
  ['adquisiciones', ['adquisicion', 'compra', 'subcontrat', 'abastec']],
  ['contabilidad', ['contabilidad', 'finanza', 'tesoreria']],
  ['legal', ['legal', 'juridic', 'administra', 'recursos humanos', 'rrhh']],
  ['oficina', ['oficina tecnica']],
  ['estudios', ['estudio', 'presupuesto']],
];

/** The area of the proposal a task of Gestión belongs to, by the name of its `area`. `null` when it matches none. */
export function areaDeLaTarea(area: string): AreaId | null {
  const known = (AREAS as readonly string[]).includes(area) ? AREA_DE_GESTION[area as (typeof AREAS)[number]] : undefined;
  if (known !== undefined) return known;
  const name = plain(area);
  return PALABRAS.find(([, words]) => words.some((word) => name.includes(word)))?.[0] ?? null;
}

/** Without a person in charge, a deliverable goes to the area that prepares its envelope. */
const AREA_DEL_SOBRE: Record<string, AreaId> = { administrativo: 'legal', tecnico: 'oficina', economico: 'estudios' };

const AREA_DEL_FRENTE: Record<FrenteId, AreaId> = {
  cubicaciones: 'estudios',
  precios: 'estudios',
  'estudio-precios': 'estudios',
  materiales: 'adquisiciones',
  cotizaciones: 'adquisiciones',
  preguntas: 'estudios',
  gastos: 'estudios',
  notas: 'estudios',
  gantt: 'oficina',
  boleta: 'contabilidad',
};

// ── Counting ────────────────────────────────────────────────────────────────────────────────────────────────

const clampPercent = (done: number, total: number): number => Math.max(1, Math.min(100, percentOf({ done, total })));

/** 1 to 100 for a mean of fractions: rounded down, 100 only when everything is done. */
const percentOfMean = (mean: number): number => (mean >= 1 - 1e-9 ? 100 : Math.max(1, Math.floor(mean * 100 + 1e-9)));

const fraction = (bar: Bar | null): number => (bar ? bar.done / bar.total : 0);

/** A front that is a count: «Sin iniciar» while nothing was done, otherwise its percent. */
function conteo(bar: Bar | null, detail: string, started = bar !== null && bar.done > 0): Pick<AvanceFrente, 'estado' | 'percent' | 'detail' | 'fraction' | 'badge'> {
  return { estado: started && bar ? 'avance' : 'sin-iniciar', percent: started && bar ? clampPercent(bar.done, bar.total) : null, detail, fraction: started ? fraction(bar) : 0, badge: null };
}

/** The partidas with a unit price or an APU, and those whose price has support, out of all of them. */
export type CuentasDePrecios = { precios: Bar | null; respaldadas: Bar | null };

export function cuentasDePrecios(
  rows: readonly ItemRow[],
  prices: Prices,
  apuKeys: ReadonlySet<string>,
  respaldos: readonly ReadonlySet<string>[],
): CuentasDePrecios {
  const conPrecio = rows.filter((row) => prices[row.key] !== undefined || apuKeys.has(row.key)).length;
  const respaldadas = rows.filter((row) => apuKeys.has(row.key) || respaldos.some((keys) => keys.has(row.key))).length;
  return { precios: makeBar(conPrecio, rows.length), respaldadas: makeBar(respaldadas, rows.length) };
}

/** The materials of the list with a complete specification, out of all of them, and the first ones that lack it. */
export type CuentaMateriales = { bar: Bar | null; faltan: string[] };

/** How many materials are specified, and how many of them already are an item of some quote request. */
export function cuentasDeMateriales(lines: readonly MaterialListLine[], pedidos: readonly QuoteItem[]): { materiales: CuentaMateriales; cotizadas: Bar | null } {
  const sinEspecificar = lines.filter((line) => !line.specified);
  return {
    materiales: { bar: makeBar(lines.length - sinEspecificar.length, lines.length), faltan: sinEspecificar.slice(0, FALTAN_MAX).map((line) => line.material) },
    cotizadas: makeBar(lines.filter((line) => hasLine(pedidos, line)).length, lines.length),
  };
}

/** How many names of materials without specification a line names before saying «y N más». */
export const FALTAN_MAX = 2;

const KEY_DATES: readonly (readonly [keyof GestionData['fechas'], string])[] = [
  ['cierre', 'Cierre'],
  ['consultas', 'Cierre de consultas'],
  ['respuestas', 'Respuestas del mandante'],
  ['visita', 'Visita a terreno'],
  ['boletaVence', 'Vence la boleta'],
];

/** The nearest key date that has not passed. */
export function proximaFechaClave(gestion: GestionData, today: Day): { label: string; day: Day } | null {
  const found = KEY_DATES.flatMap(([key, label]) => {
    const day = gestion.fechas[key];
    return day !== null && day >= today ? [{ label, day }] : [];
  });
  return found.sort((a, b) => a.day.localeCompare(b.day))[0] ?? null;
}

/** Study-backed progress (partidas, revisions, server budget) used when manual sheets or browser prices are not in charge. */
export type AvanceStudyInput = {
  quantified: Bar | null;
  latestRevision: { number: number; status: RevisionStatus } | null;
  readyDrawings: number;
  valued: Bar | null;
  backed: Bar | null;
};

/** Everything the study reads. A module that is not there is `null`. */
export type AvanceInput = {
  projectId: string;
  today: Day;
  /** Ready sheets with at least one measurement, out of the ready sheets. */
  cubicaciones: Bar | null;
  precios: Bar | null;
  respaldadas: Bar | null;
  materiales: CuentaMateriales | null;
  /** Materials of the list that are an item of a quote request, out of all of them. */
  cotizadas: Bar | null;
  cotizaciones: CotizacionesData | null;
  gestion: GestionData | null;
  entregables: EntregablesData | null;
  consultas: ConsultasData | null;
  aclaraciones: AclaracionesData | null;
  gastos: FrenteData | null;
  notas: FrenteData | null;
  study?: AvanceStudyInput | null;
};

// ── The fronts ──────────────────────────────────────────────────────────────────────────────────────────────

const prefersStudyCubicaciones = ({ cubicaciones, study }: AvanceInput): boolean =>
  Boolean(study && (!cubicaciones || (cubicaciones.done === 0 && (study.quantified?.done ?? 0) > 0)));

const prefersStudyPrecios = ({ precios, study }: AvanceInput): boolean =>
  Boolean(study?.valued && (!precios || (precios.done === 0 && study.valued.done > 0)));

const prefersStudyRespaldos = ({ respaldadas, study }: AvanceInput): boolean =>
  Boolean(study?.backed && (!respaldadas || (respaldadas.done === 0 && study.backed.done > 0)));

function frenteCubicaciones(input: AvanceInput): Omit<AvanceFrente, 'id' | 'label' | 'to'> {
  const { cubicaciones, study } = input;
  if (prefersStudyCubicaciones(input) && study) {
    if (study.quantified) {
      const rev = study.latestRevision ? `Revisión ${study.latestRevision.number} · ` : '';
      const detail =
        study.quantified.done === 0
          ? `${rev}Ninguna de las ${plural(study.quantified.total, 'partida', 'partidas')} tiene cantidad todavía.`
          : `${rev}${study.quantified.done} de ${plural(study.quantified.total, 'partida', 'partidas')} con cantidad.`;
      return conteo(study.quantified, detail);
    }
    if (study.latestRevision) {
      return conteo(null, `Revisión ${study.latestRevision.number} registrada; falta publicar las partidas.`);
    }
    if (study.readyDrawings > 0) {
      return conteo(null, `${plural(study.readyDrawings, 'plano listo', 'planos listos')} en antecedentes; falta cubicar.`);
    }
  }
  if (!cubicaciones) return conteo(null, 'Sube los planos y mide las hojas.');
  const detail = cubicaciones.done === 0 ? `Ninguna de las ${plural(cubicaciones.total, 'hoja', 'hojas')} tiene medición.` : `${cubicaciones.done} de ${plural(cubicaciones.total, 'hoja', 'hojas')} con medición.`;
  return conteo(cubicaciones, detail);
}

function frentePrecios(input: AvanceInput): Omit<AvanceFrente, 'id' | 'label' | 'to'> {
  const { precios, study } = input;
  if (prefersStudyPrecios(input) && study?.valued) {
    const bar = study.valued;
    const detail =
      bar.done === 0
        ? `Ninguna de las ${plural(bar.total, 'partida', 'partidas')} del estudio tiene precio unitario.`
        : `${bar.done} de ${plural(bar.total, 'partida', 'partidas')} del presupuesto valorizadas.`;
    return conteo(bar, detail);
  }
  if (!precios) return conteo(null, 'Todavía no hay partidas en el itemizado.');
  const detail = precios.done === 0 ? `Ninguna de las ${plural(precios.total, 'fila', 'filas')} del itemizado tiene precio ni APU.` : `${precios.done} de ${plural(precios.total, 'fila', 'filas')} del itemizado con precio o con APU.`;
  return conteo(precios, detail);
}

function frenteEstudioDePrecios(input: AvanceInput): Omit<AvanceFrente, 'id' | 'label' | 'to'> {
  const { respaldadas, precios, study } = input;
  if (prefersStudyRespaldos(input) && study?.backed) {
    const bar = study.backed;
    const detail =
      bar.done === 0
        ? `Ninguna de las ${plural(bar.total, 'partida', 'partidas')} tiene precio unitario respaldado.`
        : `${bar.done} de ${plural(bar.total, 'partida respaldada', 'partidas respaldadas')} con precio del catálogo.`;
    return conteo(bar, detail);
  }
  if (!respaldadas) return conteo(null, precios ? `Ninguna de las ${plural(precios.total, 'fila', 'filas')} del itemizado tiene precio respaldado.` : 'Todavía no hay partidas en el itemizado.');
  const detail =
    respaldadas.done === 0
      ? `Ninguna de las ${plural(respaldadas.total, 'fila', 'filas')} del itemizado tiene precio respaldado por una cotización, un APU o proyectos similares.`
      : `${respaldadas.done} de ${plural(respaldadas.total, 'fila respaldada', 'filas respaldadas')} (cotización, APU o proyectos similares).`;
  return conteo(respaldadas, detail);
}

function frenteMateriales({ materiales }: AvanceInput): Omit<AvanceFrente, 'id' | 'label' | 'to'> {
  if (!materiales?.bar) return conteo(null, 'Declara los materiales de cada partida para armar el listado.');
  const { bar, faltan } = materiales;
  const resto = bar.total - bar.done - faltan.length;
  const nombres = faltan.length === 0 ? '' : ` · faltan: ${faltan.join(', ')}${resto > 0 ? ` y ${resto} más` : ''}`;
  return conteo(bar, `${bar.done} de ${plural(bar.total, 'material especificado', 'materiales especificados')}${nombres}.`);
}

function frenteCotizaciones({ cotizaciones, cotizadas, today }: AvanceInput): Omit<AvanceFrente, 'id' | 'label' | 'to'> {
  const quotes = cotizaciones ? cotizacionesConPrecio(cotizaciones) : null;
  if (!quotes || quotes.solicitadas === 0) {
    return conteo(null, cotizadas && cotizadas.total > 0 ? `Ninguno de los ${plural(cotizadas.total, 'material', 'materiales')} del listado tiene una solicitud enviada.` : 'Pide cotizaciones a proveedores y contratistas.');
  }
  const partes: string[] = [];
  if (cotizadas) partes.push(`${cotizadas.done} de ${plural(cotizadas.total, 'material pedido', 'materiales pedidos')}`);
  partes.push(`${quotes.conPrecio} de ${quotes.solicitadas} con precio`);
  const vencidas = cotizaciones ? inviteesSinRespuesta(cotizaciones, today) : 0;
  if (vencidas > 0) partes.push(plural(vencidas, 'vencida sin respuesta', 'vencidas sin respuesta'));
  return conteo(makeBar(quotes.conPrecio, quotes.solicitadas), `${partes.join(' · ')}.`);
}

function frenteGantt({ gestion, today }: AvanceInput): Omit<AvanceFrente, 'id' | 'label' | 'to'> {
  if (!gestion || gestion.tareas.length === 0) return conteo(null, 'Crea las tareas del estudio con sus fechas.');
  const bar = makeBar(gestion.tareas.filter((tarea) => tarea.fecha !== null).length, gestion.tareas.length);
  const proxima = proximaFechaClave(gestion, today);
  const tareas = bar && bar.done === 0 ? `Ninguna de las ${plural(bar.total, 'tarea', 'tareas')} tiene fecha` : `${bar?.done ?? 0} de ${plural(gestion.tareas.length, 'tarea', 'tareas')} con fecha`;
  return conteo(bar, `${tareas}${proxima ? ` · próxima: ${proxima.label.toLowerCase()}, ${formatDay(proxima.day)}` : ''}.`);
}

function frentePreguntas({ consultas, aclaraciones }: AvanceInput): Omit<AvanceFrente, 'id' | 'label' | 'to'> {
  if (consultas && consultas.registradas > 0) {
    const bar = makeBar(consultas.respondidas, consultas.registradas);
    const abiertas = aclaraciones && aclaraciones.open > 0 ? ` · ${plural(aclaraciones.open, 'respuesta con algo abierto', 'respuestas con algo abierto')}` : '';
    return conteo(bar, `${consultas.respondidas} de ${plural(consultas.registradas, 'consulta respondida', 'consultas respondidas')}${abiertas}.`);
  }
  if (aclaraciones && aclaraciones.total > 0) {
    const bar = makeBar(aclaraciones.total - aclaraciones.open, aclaraciones.total);
    return conteo(bar, `${plural(aclaraciones.total, 'respuesta del mandante registrada', 'respuestas del mandante registradas')}, ${aclaraciones.open} con algo abierto.`);
  }
  return conteo(null, 'Escribe las consultas al mandante y registra sus respuestas.');
}

function frenteModulo(data: FrenteData | null, vacio: string): Omit<AvanceFrente, 'id' | 'label' | 'to'> {
  if (!data || data.total <= 0) return conteo(null, vacio);
  return conteo(makeBar(data.done, data.total), data.detail ?? `${data.done} de ${data.total}.`);
}

/** The state of the boletas as a sentence: what is the matter with the expiry against the validity the bases ask, and the extensions. */
function frenteBoleta({ gestion, today }: AvanceInput): Omit<AvanceFrente, 'id' | 'label' | 'to'> {
  const boletas = gestion?.boletas.filter((boleta) => !estaCerrada(boleta)) ?? [];
  const cerradas = gestion ? gestion.boletas.length - boletas.length : 0;
  if (!gestion || gestion.boletas.length === 0) return { estado: 'sin-iniciar', percent: null, detail: 'Registra la boleta de garantía: banco, número, vencimiento y extensiones.', fraction: 0, badge: null };
  if (boletas.length === 0) return { estado: 'avance', percent: null, detail: `${plural(cerradas, 'boleta devuelta', 'boletas devueltas')}.`, fraction: 1, badge: { text: BOLETA_ESTADO_LABEL.devuelta, tone: 'ok' } };

  const alertas = alertasBoletas(boletas, gestion.fechas.cierre, today);
  const tone: Tono = alertas.some((alerta) => alerta.tone === 'danger') ? 'danger' : alertas.length > 0 ? 'warning' : 'ok';
  const principal = boletas[0];
  const started = boletas.some((boleta) => boleta.estado !== 'por-pedir');
  const fractionOf = boletas.reduce((sum, boleta) => sum + avanceBoleta(boleta), 0) / boletas.length;
  const estado = boletas.length === 1 ? BOLETA_ESTADO_LABEL[principal.estado] : `${boletas.length} boletas`;
  return {
    estado: started ? 'avance' : 'sin-iniciar',
    percent: null,
    detail: `${boletas.map((boleta) => lineaBoleta(boleta, gestion.fechas.cierre, boletas.length > 1)).join(' · ')}.`,
    fraction: fractionOf,
    badge: { text: estado, tone },
  };
}

/** «Vence 20-01-2027, 5 días antes de la vigencia mínima (25-01-2027) · 1 extensión solicitada». */
function lineaBoleta(boleta: Boleta, cierre: Day | null, nombrar: boolean): string {
  const prefijo = nombrar ? `${nombreBoleta(boleta)}: ` : '';
  const check = vigencia(boleta, cierre);
  const pendientes = extensionesPendientes(boleta).length;
  const aprobadas = boleta.extensiones.filter((item) => item.estado === 'aprobada').length;
  const extensiones = [
    pendientes > 0 ? plural(pendientes, 'extensión solicitada', 'extensiones solicitadas') : null,
    aprobadas > 0 ? plural(aprobadas, 'extensión aprobada', 'extensiones aprobadas') : null,
  ].filter((text): text is string => text !== null);
  if (boleta.estado === 'por-pedir') return `${prefijo}por pedir al banco`;
  const vence = check ? (check.holgura >= 0 ? `vence ${formatDay(check.vence)}, cumple la vigencia mínima (${formatDay(check.minima)})` : `vence ${formatDay(check.vence)}, ${plural(-check.holgura, 'día', 'días')} antes de la vigencia mínima (${formatDay(check.minima)})`) : 'sin vencimiento o vigencia mínima para comparar';
  return `${prefijo}${[vence, ...extensiones].join(' · ')}`;
}

const FRENTES: readonly { id: FrenteId; label: string; to: (input: AvanceInput) => string; read: (input: AvanceInput) => Omit<AvanceFrente, 'id' | 'label' | 'to'> }[] = [
  { id: 'cubicaciones', label: 'Cubicaciones', to: (input) => (prefersStudyCubicaciones(input) ? resumenLinks.cubicacion(input.projectId) : resumenLinks.hojas(input.projectId)), read: frenteCubicaciones },
  { id: 'materiales', label: 'Listado de materiales', to: (input) => resumenLinks.materiales(input.projectId), read: frenteMateriales },
  { id: 'precios', label: 'Precios unitarios', to: (input) => (prefersStudyPrecios(input) ? resumenLinks.propuesta(input.projectId) : resumenLinks.presupuesto(input.projectId)), read: frentePrecios },
  { id: 'estudio-precios', label: 'Estudio de precios', to: (input) => (prefersStudyRespaldos(input) ? resumenLinks.propuesta(input.projectId) : resumenLinks.presupuesto(input.projectId)), read: frenteEstudioDePrecios },
  { id: 'cotizaciones', label: 'Cotizaciones', to: (input) => resumenLinks.cotizaciones(input.projectId), read: frenteCotizaciones },
  { id: 'gantt', label: 'Carta Gantt', to: (input) => resumenLinks.gestion(input.projectId), read: frenteGantt },
  { id: 'preguntas', label: 'Preguntas y respuestas', to: (input) => resumenLinks.aclaraciones(input.projectId), read: frentePreguntas },
  { id: 'gastos', label: 'Gastos generales', to: (input) => resumenLinks.gastos(input.projectId), read: (input) => frenteModulo(input.gastos, 'Todavía no se registran gastos generales.') },
  { id: 'notas', label: 'Notas al presupuesto', to: (input) => resumenLinks.notas(input.projectId), read: (input) => frenteModulo(input.notas, 'Todavía no hay notas técnicas ni generales.') },
  { id: 'boleta', label: 'Boleta de garantía', to: (input) => resumenLinks.gestion(input.projectId), read: frenteBoleta },
];

// ── The areas ───────────────────────────────────────────────────────────────────────────────────────────────

type Parte = { fraction: number; done: number; text: string | null };

function partesDelArea(area: AreaId, input: AvanceInput, frentes: readonly AvanceFrente[]): Parte[] {
  const { gestion, entregables, today } = input;
  const partes: Parte[] = [];

  const tareas = gestion?.tareas.filter((tarea) => areaDeLaTarea(tarea.area) === area) ?? [];
  if (tareas.length > 0) {
    const done = tareas.filter(isEntregada).length;
    partes.push({ fraction: done / tareas.length, done, text: `${done} de ${plural(tareas.length, 'tarea entregada', 'tareas entregadas')}` });
  }

  const deLaArea = entregables?.items.filter((item) => {
    const persona = gestion?.equipo.find((candidate) => candidate.id === item.responsableId);
    return (persona ? areaDeLaTarea(persona.area) : AREA_DEL_SOBRE[item.sobre]) === area;
  });
  if (deLaArea && deLaArea.length > 0) {
    const done = deLaArea.filter((item) => item.estado === 'listo' || item.estado === 'entregado').length;
    partes.push({ fraction: done / deLaArea.length, done, text: `${done} de ${plural(deLaArea.length, 'entregable listo', 'entregables listos')}` });
  }

  if (area === 'terreno' && gestion?.fechas.visita) {
    const hecha = gestion.fechas.visita <= today;
    partes.push({ fraction: hecha ? 1 : 0, done: hecha ? 1 : 0, text: hecha ? `Visita hecha el ${formatDay(gestion.fechas.visita)}` : `Visita el ${formatDay(gestion.fechas.visita)}` });
  }

  const propios = frentes.filter((frente) => AREA_DEL_FRENTE[frente.id] === area);
  if (propios.length > 0) {
    const conAvance = propios.filter((frente) => frente.estado === 'avance').length;
    const mean = propios.reduce((sum, frente) => sum + frente.fraction, 0) / propios.length;
    partes.push({ fraction: mean, done: conAvance, text: `${conAvance} de ${plural(propios.length, 'frente con avance', 'frentes con avance')}` });
  }
  return partes;
}

function calcularAreas(input: AvanceInput, frentes: readonly AvanceFrente[]): AvanceArea[] {
  // Without any task or deliverable there are no bases to say what applies: every area is still to begin.
  const basesConocidas = (input.gestion?.tareas.length ?? 0) > 0 || (input.entregables?.items.length ?? 0) > 0;
  return AREA_ORDER.map((id): AvanceArea => {
    const label = AREA_LABEL[id];
    const partes = partesDelArea(id, input, frentes);
    if (partes.length === 0) {
      return basesConocidas
        ? { id, label, estado: 'no-aplica', percent: null, detail: 'Ninguna tarea ni entregable de las bases es de esta área.' }
        : { id, label, estado: 'sin-iniciar', percent: null, detail: 'Todavía no hay tareas ni entregables.' };
    }
    const detail = `${partes.flatMap((parte) => (parte.text ? [parte.text] : [])).join(' · ')}.`;
    const started = partes.some((parte) => parte.done > 0);
    const mean = partes.reduce((sum, parte) => sum + parte.fraction, 0) / partes.length;
    return { id, label, estado: started ? 'avance' : 'sin-iniciar', percent: started ? percentOfMean(mean) : null, detail };
  });
}

/** The progress of the study by front and by area, and the total. Pure: everything it reads is in `input`. */
export function calcularAvance(input: AvanceInput): AvanceDelEstudio {
  const porFrente = FRENTES.map((frente): AvanceFrente => ({ id: frente.id, label: frente.label, to: frente.to(input), ...frente.read(input) }));
  const comenzados = porFrente.some((frente) => frente.estado === 'avance');
  const mean = porFrente.reduce((sum, frente) => sum + frente.fraction, 0) / porFrente.length;
  return {
    total: comenzados ? percentOfMean(mean) : null,
    porFrente,
    porArea: calcularAreas(input, porFrente),
  };
}

// ── Reading a project ───────────────────────────────────────────────────────────────────────────────────────

/** What a project reads from the browser: the modules it saved, and the counts of the itemizado that its summary kept. */
export function leerAvance(projectId: string, today: Day = todayDay()): AvanceInput {
  const snapshot = readSnapshot(projectId);
  return {
    projectId,
    today,
    cubicaciones: snapshot?.medir ?? null,
    precios: snapshot?.precios ?? null,
    respaldadas: snapshot?.respaldadas ?? null,
    materiales: snapshot?.materiales ? { bar: snapshot.materiales, faltan: snapshot.faltanMateriales } : null,
    cotizadas: snapshot?.cotizadas ?? null,
    cotizaciones: cotizacionesSource.read(projectId),
    gestion: gestionSource.read(projectId),
    entregables: entregablesSource.read(projectId),
    consultas: consultasSource.read(projectId),
    aclaraciones: aclaracionesSource.read(projectId),
    gastos: gastosSource.read(projectId),
    notas: notasSource.read(projectId),
  };
}

/**
 * How far the study of a project is, by front and by area, from what the project saved in the browser. The sheets and
 * the partidas are the ones of the last time its summary was open; the rest is read now. Without a summary seen yet,
 * those two fronts say «Sin iniciar». It also serves the list of projects.
 */
export function avanceDelEstudio(projectId: string): AvanceDelEstudio {
  return calcularAvance(leerAvance(projectId));
}

/** The keys of the rows whose unit price has support: an APU, a quote with a price, or the comparison with similar projects. */
export function respaldosDe(projectId: string): { apuKeys: ReadonlySet<string>; respaldos: readonly ReadonlySet<string>[] } {
  return { apuKeys: apuKeysOf(projectId), respaldos: [quotedKeysOf(projectId), new Set(similaresSource.read(projectId) ?? [])] };
}
