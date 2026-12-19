import { SIN_AREAS, type AvancePorArea } from './areas';

/** What the Estudios view needs of the progress of one project: the total and one percent per area. */
export type AvanceEstudio = { total: number | null; porArea: AvancePorArea };

/**
 * The one place that knows where the progress comes from. It is `avanceDelEstudio` of `resumen/avance.ts`
 * (`feat/guarantee-and-progress`); until that file is in `dev`, nothing is counted and every study says «Sin iniciar».
 * To connect it: import it here and map its `porArea` to `AvancePorArea`; nothing else changes.
 */
export const avanceDelEstudio = (_projectId: string): AvanceEstudio => ({
  total: null,
  porArea: SIN_AREAS,
});
