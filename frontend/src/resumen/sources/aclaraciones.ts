import { getAclaracionesStore, type AclaracionesState } from '../../pendientes/aclaraciones/store';
import type { ResumenSource } from './source';

/** Aclaraciones (`gw:aclaraciones:<projectId>`): the answers of the mandante and what they change. It is in `dev`, so it is read with its own store. */
export type AclaracionesData = {
  total: number;
  /** The answer left something undefined, or it changes a partida that was not applied or reviewed yet. */
  open: number;
};

export function summarizeAclaraciones(state: AclaracionesState): AclaracionesData {
  const open = state.items.filter((item) => item.stillOpen || item.links.some((link) => link.applied === null)).length;
  return { total: state.items.length, open };
}

export const aclaracionesSource: ResumenSource<AclaracionesData> = {
  id: 'aclaraciones',
  read: (projectId) => summarizeAclaraciones(getAclaracionesStore().get(projectId)),
};
