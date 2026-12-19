import { paths } from '../app/paths';
import type { Hallazgo } from './types';

/** Where a finding leads: the place it carries, or the sheet at its location. */
export function enlaceDe(projectId: string, hallazgo: Hallazgo): string {
  if (hallazgo.enlace) return hallazgo.enlace;
  const place = hallazgo.ubicacion;
  return place ? `${paths.page(projectId, place.hojaId)}?x=${place.x}&y=${place.y}` : paths.resumen(projectId);
}
