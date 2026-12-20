import { IS_MOCK } from '../api';
import { addDays, todayDay, type Day } from '../gestion/dates';
import { EJEMPLO_PROJECT_ID } from '../gestion/ejemplo';
import { PLANTILLA_BASES } from './plantilla';
import type { EntregablesState, EstadoEntregable } from './types';

/**
 * Where each item of `PLANTILLA_BASES` stands in the sample: who prepares it (an id of the sample team of Gestión), the
 * days from today until it expires, and its state. Same order as the template.
 */
const REPARTO: { responsableId: string; dias: number; estado: EstadoEntregable }[] = [
  { responsableId: 'ej-contabilidad', dias: 12, estado: 'en-preparacion' },
  { responsableId: 'ej-legal', dias: 10, estado: 'entregado' },
  { responsableId: 'ej-legal', dias: 9, estado: 'listo' },
  { responsableId: 'ej-legal', dias: 11, estado: 'pendiente' },
  { responsableId: 'ej-rrhh', dias: -1, estado: 'en-preparacion' },
  { responsableId: 'ej-tecnica', dias: 8, estado: 'en-preparacion' },
  { responsableId: 'ej-rrhh', dias: 8, estado: 'listo' },
  { responsableId: 'ej-tecnica', dias: 10, estado: 'pendiente' },
  { responsableId: 'ej-tecnica', dias: 10, estado: 'en-preparacion' },
  { responsableId: 'ej-tecnica', dias: -2, estado: 'pendiente' },
  { responsableId: 'ej-estudios', dias: 12, estado: 'en-preparacion' },
  { responsableId: 'ej-estudios', dias: 12, estado: 'pendiente' },
  { responsableId: 'ej-estudios', dias: 13, estado: 'pendiente' },
];

/**
 * The 13 items of the simulated reading of the bases, spread over the three envelopes with the people of the sample
 * team of Gestión: three are ready or delivered and two are overdue. They are marked as coming from the simulated
 * reading, so the tab keeps saying «Lista típica de licitación de obra: revisa cada fuente con tus bases».
 */
export function ejemploEntregables(today: Day): EntregablesState {
  return {
    items: PLANTILLA_BASES.map((base, index) => {
      const { responsableId, dias, estado } = REPARTO[index]!;
      return {
        id: `ej-entregable-${index + 1}`,
        nombre: base.nombre,
        requisito: base.requisito,
        fuente: base.fuente,
        sobre: base.sobre,
        responsableId,
        vencimiento: addDays(today, dias),
        estado,
        origen: 'simulada' as const,
      };
    }),
  };
}

/** The sample for the simulated app only: its building project, and only while nothing was saved for it. */
export function sampleFor(projectId: string, enabled: boolean, today: Day = todayDay()): EntregablesState | null {
  return enabled && projectId === EJEMPLO_PROJECT_ID ? ejemploEntregables(today) : null;
}

/** What the real store uses to fill a project with nothing saved. */
export function defaultSeed(projectId: string): EntregablesState | null {
  return sampleFor(projectId, IS_MOCK);
}
