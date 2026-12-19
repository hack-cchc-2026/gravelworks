import { IS_MOCK } from '../api';
import type { ProjectEntry } from '../cartera/store';
import { addDays, todayDay, type Day } from '../gestion/dates';
import type { Estudio } from './store';

/**
 * Ids of the sample projects of the simulated app (`MOCK_SEED`). Written here, not imported, so the simulation stays out
 * of a production bundle; a test checks they are the same ones.
 */
export const EJEMPLO_IDS = {
  edificio: '5eed0000-0000-4000-8000-000000000002',
  permiso: '5eed0000-0000-4000-8000-000000000003',
  licitacion: '5eed0000-0000-4000-8000-000000000004',
} as const;

const IDS: readonly string[] = Object.values(EJEMPLO_IDS);

/** A sample study is marked in the list, so nobody takes it for a real one. */
export const esEjemplo = (projectId: string): boolean => IS_MOCK && IDS.includes(projectId);

const base = { documentos: null, hechos: [] as string[] };

/** The sample studies: a private tender being studied, a building permit in process and a public tender already submitted. */
export function ejemploEstudio(projectId: string, today: Day): Estudio | null {
  switch (projectId) {
    case EJEMPLO_IDS.edificio:
      // Its closing is the one of Gestión (15 days from today).
      return {
        ...base,
        tipo: 'licitacion-privada',
        mandante: 'Inmobiliaria de ejemplo',
        cierre: null,
        dom: '',
        numeroIngreso: '',
        fechaIngreso: null,
      };
    case EJEMPLO_IDS.permiso:
      return {
        ...base,
        tipo: 'permiso-edificacion',
        mandante: 'Propietario de ejemplo',
        cierre: addDays(today, 9),
        dom: 'DOM de ejemplo',
        numeroIngreso: 'EJ-2026-0001',
        fechaIngreso: addDays(today, -12),
        hechos: ['solicitud', 'cip', 'arquitectura', 'superficies', 'dominio', 'calculo'],
      };
    case EJEMPLO_IDS.licitacion:
      return {
        ...base,
        tipo: 'licitacion-publica',
        mandante: 'Municipalidad de ejemplo',
        cierre: addDays(today, -2),
        dom: '',
        numeroIngreso: '',
        fechaIngreso: null,
      };
    default:
      return null;
  }
}

/** The state the sample studies start with in the portfolio. */
export const EJEMPLO_CARTERA: Readonly<Record<string, ProjectEntry>> = {
  [EJEMPLO_IDS.edificio]: { estado: 'estudio' },
  [EJEMPLO_IDS.permiso]: { estado: 'enviada' },
  [EJEMPLO_IDS.licitacion]: { estado: 'enviada' },
};

/** What the real store uses to fill a project with nothing saved: the samples, only in the simulated app. */
export function defaultSeed(projectId: string): Estudio | null {
  return IS_MOCK ? ejemploEstudio(projectId, todayDay()) : null;
}

/** The portfolio entries to start from, only in the simulated app. */
export function defaultCarteraSeed(): Readonly<Record<string, ProjectEntry>> | null {
  return IS_MOCK ? EJEMPLO_CARTERA : null;
}
