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

export const BOLETA_TIPOS = ['seriedad', 'cumplimiento'] as const;
/** Seriedad de la oferta (goes with the offer) or fiel cumplimiento (goes with the contract). */
export type BoletaTipo = (typeof BOLETA_TIPOS)[number];
export const BOLETA_TIPO_LABEL: Record<BoletaTipo, string> = { seriedad: 'Seriedad de la oferta', cumplimiento: 'Fiel cumplimiento' };

export const BOLETA_ESTADOS = ['por-pedir', 'solicitada', 'emitida', 'entregada', 'devuelta'] as const;
export type BoletaEstado = (typeof BOLETA_ESTADOS)[number];
export const BOLETA_ESTADO_LABEL: Record<BoletaEstado, string> = {
  'por-pedir': 'Por pedir',
  solicitada: 'Solicitada',
  emitida: 'Emitida',
  entregada: 'Entregada',
  devuelta: 'Devuelta',
};

export const EXTENSION_ESTADOS = ['solicitada', 'aprobada', 'rechazada'] as const;
export type ExtensionEstado = (typeof EXTENSION_ESTADOS)[number];
export const EXTENSION_ESTADO_LABEL: Record<ExtensionEstado, string> = { solicitada: 'Solicitada', aprobada: 'Aprobada', rechazada: 'Rechazada' };

/** A request to the bank to move the expiry of a boleta. Only an approved one moves it. */
export type Extension = {
  id: string;
  /** The day it was asked to the bank. */
  solicitud: Day | null;
  nuevoVencimiento: Day | null;
  /** Why, for example «Postergación del cierre por aclaración N°3». */
  motivo: string;
  estado: ExtensionEstado;
  /** What the bank charges for it, in pesos. `null` is not known, never zero. */
  comision: number | null;
};

export const DOCUMENTO_TIPOS = ['solicitud', 'boleta', 'endoso', 'extension', 'otro'] as const;
export type DocumentoTipo = (typeof DOCUMENTO_TIPOS)[number];
export const DOCUMENTO_TIPO_LABEL: Record<DocumentoTipo, string> = {
  solicitud: 'Carta de solicitud al banco',
  boleta: 'Boleta escaneada',
  endoso: 'Endoso',
  extension: 'Carta de extensión',
  otro: 'Otro',
};

/** A record of a supporting file. Nothing is uploaded: it is the name of the file kept elsewhere. */
export type Documento = {
  id: string;
  nombre: string;
  tipo: DocumentoTipo;
  fecha: Day | null;
  /** The extension a «carta de extensión» belongs to. */
  extensionId: string | null;
};

/**
 * A boleta de garantía. The dates can be written as the bases and the bank write them: the expiry as a day or as the
 * `duracion` in days from the emisión, and the minimum validity as a day or as `vigenciaExigida` days after the cierre.
 */
export type Boleta = {
  id: string;
  tipo: BoletaTipo;
  banco: string;
  numero: string;
  beneficiario: string;
  monto: number | null;
  moneda: 'CLP' | 'UF';
  estado: BoletaEstado;
  /** Days after the cierre that the boleta must still be valid, as the bases ask. */
  vigenciaExigida: number | null;
  /** The minimum validity as a day. When empty, `vigenciaExigida` after the cierre is used. */
  vigenciaMinima: Day | null;
  emision: Day | null;
  /** Days the boleta lasts from its emisión, as the bank writes it. */
  duracion: number | null;
  /** The expiry as a day. When empty, the emisión plus `duracion` is used. */
  vencimiento: Day | null;
  extensiones: Extension[];
  documentos: Documento[];
};

export type Fechas = {
  cierre: Day | null;
  consultas: Day | null;
  respuestas: Day | null;
  visita: Day | null;
};

export type GestionState = {
  fechas: Fechas;
  equipo: Persona[];
  tareas: Tarea[];
  /** The boletas de garantía of the tender. The one saved by earlier versions is the first, of type seriedad. */
  boletas: Boleta[];
};

export const EMPTY_STATE: GestionState = {
  fechas: { cierre: null, consultas: null, respuestas: null, visita: null },
  equipo: [],
  tareas: [],
  boletas: [],
};
