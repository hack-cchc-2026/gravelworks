import { avanceDelEstudio as calcularAvance } from '../resumen/avance';
import { AREA_IDS, NO_APLICA, SIN_AREAS, type AvancePorArea } from './areas';

/** What the Estudios view needs of the progress of one project: the total and one percent per area. */
export type AvanceEstudio = { total: number | null; porArea: AvancePorArea };

/**
 * The one place that knows where the progress comes from: `avanceDelEstudio` of `resumen/avance.ts`. An area with nothing
 * counted is `null` («Sin iniciar»), and one the bases do not ask for is `no-aplica`; neither is ever a 0 %.
 */
export function avanceDelEstudio(projectId: string): AvanceEstudio {
  const { total, porArea } = calcularAvance(projectId);
  const result: AvancePorArea = { ...SIN_AREAS };
  for (const area of porArea) {
    if (!AREA_IDS.includes(area.id)) continue;
    result[area.id] = area.estado === 'no-aplica' ? NO_APLICA : area.estado === 'avance' ? area.percent : null;
  }
  return { total, porArea: result };
}
