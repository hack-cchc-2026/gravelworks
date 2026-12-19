import type { Day } from '../resumen/days';

/** How much a finding matters. It always shows with an icon and a word, never only a color. */
export type Gravedad = 'alta' | 'media' | 'baja';

export const GRAVEDADES: readonly Gravedad[] = ['alta', 'media', 'baja'];

export const GRAVEDAD_LABEL: Record<Gravedad, string> = { alta: 'Alta', media: 'Media', baja: 'Baja' };

/** The module a finding comes from, to filter by it. `capas` is the crossing of disciplines, when that module is connected. */
export type Modulo = 'medir' | 'itemizado' | 'presupuesto' | 'materiales' | 'cotizaciones' | 'gestion' | 'versiones' | 'licitacion' | 'pendientes' | 'capas';

export const MODULO_LABEL: Record<Modulo, string> = {
  medir: 'Medir',
  itemizado: 'Itemizado',
  presupuesto: 'Presupuesto',
  materiales: 'Materiales',
  cotizaciones: 'Cotizaciones',
  gestion: 'Gestión',
  versiones: 'Versiones',
  licitacion: 'Licitación',
  pendientes: 'Pendientes',
  capas: 'Cruce de especialidades',
};

/** Where a finding comes from: the module and the thing in it (a partida, a sheet, a date). */
export type Origen = { modulo: Modulo; ref: string };

/** A point of a sheet, in its 0 to 1 coordinates, for the findings that sit at one place of a plan. */
export type Ubicacion = { hojaId: string; x: number; y: number };

type Base = {
  /** Stable between visits: it is built from the thing it is about, so what a person saved about it still points at it. */
  id: string;
  gravedad: Gravedad;
  titulo: string;
  detalle: string;
  origen: Origen;
  /** The place of the app where it is solved. */
  enlace: string;
  ubicacion?: Ubicacion;
};

export type Inconsistencia = Base & { tipo: 'inconsistencia' };

/** What «Ya lo sé» writes, and where. `nota` has no field in the app to hold it: it is kept in the review. */
export type DatoSupuesto =
  | { kind: 'porcentaje'; campo: 'gg' | 'utilidades' }
  | { kind: 'altura'; conditionId: string }
  | { kind: 'cotizacion'; requestId: string; itemId: string }
  | { kind: 'material'; itemId: string }
  | { kind: 'nota' };

/** Something the app assumes today, with the question that would remove the assumption. */
export type Supuesto = Base & {
  tipo: 'supuesto';
  /** Written for the mandante, formal, in the Spanish of Chile. */
  pregunta: string;
  /** The partida or request it affects, when there is one. */
  partida: string | null;
  /** «Si cambia, afecta $X en la partida Y», when it can be computed. */
  impacto: string | null;
  dato: DatoSupuesto;
};

export type Hallazgo = Inconsistencia | Supuesto;

/** Limits the person can change: the usual range of overheads and profit, and how far a manual price may be from its APU. */
export type Rangos = {
  gg: { min: number; max: number };
  utilidades: { min: number; max: number };
  /** Percent of difference between a price typed by hand and its APU that is accepted. */
  apu: number;
};

export const RANGOS_POR_OMISION: Rangos = {
  gg: { min: 8, max: 20 },
  utilidades: { min: 5, max: 15 },
  apu: 30,
};

/** A source that crosses disciplines (architecture against paving, for instance). It is registered by the module that has it. */
export type FuenteCruces = (projectId: string) => Hallazgo[];

export type { Day };
