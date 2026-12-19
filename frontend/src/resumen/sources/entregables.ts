import { estaVencido } from '../../entregables/model';
import { getEntregablesStore } from '../../entregables/store';
import type { EntregablesState, EstadoEntregable } from '../../entregables/types';
import type { Day } from '../days';
import type { ResumenSource } from './source';

/**
 * Entregables (`gw:entregables:<projectId>`): what the bases ask to deliver in each envelope. It is in this app, so it is
 * read with its own store. `null` while the list is empty: the module has nothing for the project.
 */
export type EntregablesData = { items: { vencimiento: Day | null; estado: EstadoEntregable }[] };

export function summarizeEntregables(state: EntregablesState): EntregablesData | null {
  if (state.items.length === 0) return null;
  return { items: state.items.map((item) => ({ vencimiento: item.vencimiento, estado: item.estado })) };
}

export const entregablesSource: ResumenSource<EntregablesData> = {
  id: 'entregables',
  read: (projectId) => summarizeEntregables(getEntregablesStore().get(projectId)),
};

/** Overdue deliverables: the expiry passed and they are neither ready nor delivered. Same rule as the tab. */
export function entregablesVencidos(data: EntregablesData, today: Day): number {
  return data.items.filter((item) => estaVencido(item, today)).length;
}
