import type { Day } from '../gestion/dates';

/** The envelopes of a public tender of works. */
export const SOBRES_ENTREGABLE = ['administrativo', 'tecnico', 'economico'] as const;
export type SobreEntregable = (typeof SOBRES_ENTREGABLE)[number];

export const SOBRE_LABEL: Record<SobreEntregable, string> = {
  administrativo: 'Sobre administrativo',
  tecnico: 'Sobre técnico',
  economico: 'Sobre económico',
};

export const ESTADOS_ENTREGABLE = ['pendiente', 'en-preparacion', 'listo', 'entregado'] as const;
export type EstadoEntregable = (typeof ESTADOS_ENTREGABLE)[number];

export const ESTADO_ENTREGABLE_LABEL: Record<EstadoEntregable, string> = {
  pendiente: 'Pendiente',
  'en-preparacion': 'En preparación',
  listo: 'Listo',
  entregado: 'Entregado',
};

/** Where an item came from: written by the person, or proposed by the simulated reading of the bases. */
export type Origen = 'manual' | 'simulada';

export type Entregable = {
  id: string;
  nombre: string;
  /** What the bases ask for, in a short text. */
  requisito: string;
  /** Where the bases say it, for example «Bases administrativas, punto 8.2». */
  fuente: string;
  sobre: SobreEntregable;
  /** An id of the team of Gestión. `null` is nobody; an id that is no longer in the team is shown as nobody. */
  responsableId: string | null;
  vencimiento: Day | null;
  estado: EstadoEntregable;
  origen: Origen;
};

export type EntregablesState = { items: Entregable[] };

export const EMPTY_ENTREGABLES: EntregablesState = { items: [] };
