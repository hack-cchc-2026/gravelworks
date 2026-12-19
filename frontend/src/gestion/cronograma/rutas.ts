import { paths } from '../../app/paths';
import type { ItemCrono } from './model';

/** Where a click on an item goes in another tab. Tasks and key dates are in Gestión itself, so they have none. */
export function rutaDelItem(projectId: string, item: ItemCrono): string | null {
  if (item.fuente === 'entregable') return `${paths.entregables(projectId)}?entregable=${encodeURIComponent(item.refId)}`;
  if (item.fuente === 'cotizacion') return `${paths.cotizaciones(projectId)}?solicitud=${encodeURIComponent(item.refId)}`;
  return null;
}
