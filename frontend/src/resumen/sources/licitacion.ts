import { getLicitacionStore } from '../../itemizado/licitacion/store';
import type { TenderState } from '../../itemizado/licitacion/compute';
import type { ResumenSource } from './source';

/** Licitación (`gw:licitacion:<projectId>`): the itemizado that the mandante delivers, linked to the measured partidas. It is in `dev`, so it is read with its own store. */
export const licitacionSource: ResumenSource<TenderState> = {
  id: 'licitacion',
  read: (projectId) => getLicitacionStore().get(projectId),
};
