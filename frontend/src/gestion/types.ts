import type { Day } from './dates';

/** The areas of the business that a task can go to. A person can also write another one. */
export const AREAS = [
  'Estudios',
  'Oficina técnica',
  'Adquisiciones',
  'Contabilidad y finanzas',
  'Legal',
  'Recursos humanos',
  'Gerencia',
] as const;

/** The envelopes of a tender. «Interno» is work the team does that is not delivered to the mandante. */
export const SOBRES = ['Administrativo', 'Técnico', 'Económico', 'Interno'] as const;
export type Sobre = (typeof SOBRES)[number];

export const ESTADOS = ['pendiente', 'solicitada', 'acuso', 'en-curso', 'entregada', 'bloqueada'] as const;
export type Estado = (typeof ESTADOS)[number];

export const ESTADO_LABEL: Record<Estado, string> = {
  pendiente: 'Pendiente',
  solicitada: 'Solicitada',
  acuso: 'Acusó recibo',
  'en-curso': 'En curso',
  entregada: 'Entregada',
  bloqueada: 'Bloqueada',
};

/** Which typical task a task came from. The alerts about the boleta look for these, never for a title. */
export type Clave = 'boleta-pedir' | 'boleta-tener' | 'balance' | 'curriculums' | 'experiencia' | 'programa' | 'itemizado' | 'flujo' | 'declaraciones' | 'revision';

export type Persona = {
  id: string;
  nombre: string;
  area: string;
  contacto: string;
  /** The person who studies the tender. At most one. */
  responsableEstudio: boolean;
  /** The person of the company directory (src/equipo) this one is. A project team is made of links to the directory. */
  directorioId?: string;
};

export type Tarea = {
  id: string;
  titulo: string;
  sobre: Sobre;
  area: string;
  responsableId: string | null;
  fecha: Day | null;
  estado: Estado;
  nota: string;
  /** What was delivered: a document name or a link. Always filled when `estado` is «entregada». */
  entregado: string;
  /** Created from the template and not yet accepted. */
  propuesta: boolean;
  clave: Clave | null;
  /** The day the state last changed; «acusó recibo» without progress is counted from here. */
  estadoDesde: Day;
};

/** The boleta de garantía de seriedad de la oferta. */
export type Boleta = {
  monto: number | null;
  /** Days after the cierre that the boleta must still be valid, as the bases ask. */
  vigenciaExigida: number | null;
  emision: Day | null;
  /** Days the boleta lasts from its emisión, as the bank writes it. */
  duracion: number | null;
};

export type Fechas = {
  cierre: Day | null;
  consultas: Day | null;
  respuestas: Day | null;
  visita: Day | null;
  boleta: Boleta;
};

export type GestionState = {
  fechas: Fechas;
  equipo: Persona[];
  tareas: Tarea[];
};

export const EMPTY_BOLETA: Boleta = { monto: null, vigenciaExigida: null, emision: null, duracion: null };

export const EMPTY_STATE: GestionState = {
  fechas: { cierre: null, consultas: null, respuestas: null, visita: null, boleta: EMPTY_BOLETA },
  equipo: [],
  tareas: [],
};
