import type { Day } from '../gestion/dates';

export type Prioridad = 1 | 2 | 3;

/** Los ocho agentes especialistas. El Orquestador (el motor de acciones) decide cuál se ocupa de cada cosa. */
export type Agente =
  | 'analista-documental'
  | 'analista-de-bases'
  | 'especialista-en-itemizados'
  | 'cubicador'
  | 'motor-de-calculo'
  | 'revisor-tecnico'
  | 'especialista-en-presupuestos'
  | 'gestor-de-consultas';

export const AGENTES: readonly Agente[] = [
  'analista-documental',
  'analista-de-bases',
  'especialista-en-itemizados',
  'cubicador',
  'motor-de-calculo',
  'revisor-tecnico',
  'especialista-en-presupuestos',
  'gestor-de-consultas',
];

export const AGENTE_LABEL: Record<Agente, string> = {
  'analista-documental': 'Analista documental',
  'analista-de-bases': 'Analista de bases',
  'especialista-en-itemizados': 'Especialista en itemizados',
  cubicador: 'Cubicador',
  'motor-de-calculo': 'Motor de cálculo',
  'revisor-tecnico': 'Revisor técnico',
  'especialista-en-presupuestos': 'Especialista en presupuestos',
  'gestor-de-consultas': 'Gestor de consultas',
};

export type Area = 'estudio' | 'cotizaciones' | 'garantias' | 'equipo' | 'inmobiliaria' | 'planos' | 'costos';

export const AREA_LABEL: Record<Area, string> = {
  estudio: 'Estudio',
  cotizaciones: 'Cotizaciones',
  garantias: 'Garantías',
  equipo: 'Equipo',
  inmobiliaria: 'Inmobiliaria',
  planos: 'Planos',
  costos: 'Costos',
};

export const AREAS: readonly Area[] = ['estudio', 'cotizaciones', 'garantias', 'equipo', 'inmobiliaria', 'planos', 'costos'];

/** Bajo: se puede hacer solo y deshacer. Alto: siempre espera el clic de la persona. */
export type Riesgo = 'bajo' | 'alto';

export type TipoBorrador = 'correo' | 'consulta' | 'solicitud-cotizacion' | 'extension-boleta' | 'tarea';

export type Borrador = { tipo: TipoBorrador; asunto?: string; cuerpo: string; para?: string };

export type Ejecutar =
  | { tipo: 'link'; to: string }
  | { tipo: 'mailto'; para?: string; asunto: string; cuerpo: string }
  | { tipo: 'crear-consulta'; texto: string }
  | { tipo: 'crear-tarea'; titulo: string; fecha: Day | null; nota?: string }
  | { tipo: 'copiar'; texto: string }
  /** Anota una fecha en el calendario propio del agente (el .ics). No toca ningún otro módulo. */
  | { tipo: 'agendar'; titulo: string; dia: Day; descripcion?: string };

export type Accion = {
  /** Estable mientras la situación sea la misma: se arma con la fuente y las ids de las cosas, nunca con fechas. */
  id: string;
  prioridad: Prioridad;
  area: Area;
  /** El agente especialista que se ocupa. */
  agente: Agente;
  riesgo: Riesgo;
  proyecto: { id: string; nombre: string };
  titulo: string;
  /** La evidencia en una línea, con cifras. */
  porque: string;
  impacto?: { monto?: number; dias?: number };
  vence?: Day;
  /** Si lo que falta bloquea la oferta. Sube la prioridad. */
  bloquea?: boolean;
  borrador?: Borrador;
  ejecutar: Ejecutar;
  /** La pestaña donde se ve la causa. */
  ver?: string;
  fuente: string;
};

export type ProyectoRef = { id: string; nombre: string };

/** Lo que recibe cada fuente. */
export type ContextoFuente = { hoy: Day; proyectos: readonly ProyectoRef[] };

export type FuenteFn = (contexto: ContextoFuente) => Accion[];

/** Las acciones que ejecutan algo dentro de la app, y por eso se pueden hacer solas y deshacer. */
export const TIPOS_AUTOMATICOS: readonly Ejecutar['tipo'][] = ['agendar', 'crear-tarea', 'crear-consulta'];
