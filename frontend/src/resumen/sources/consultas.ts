import { getAclaracionesStore } from '../../pendientes/aclaraciones/store';
import { getPendientesStore } from '../../pendientes/store';
import type { ResumenSource } from './source';

/** The queries the team wrote to the mandante (Pendientes) and how many already have an answer that settles them. */
export type ConsultasData = { registradas: number; respondidas: number };

/** `null` while no query was written: there is nothing to answer. An answer that leaves something undefined does not settle it. */
export const consultasSource: ResumenSource<ConsultasData> = {
  id: 'consultas',
  read(projectId) {
    const { custom } = getPendientesStore().get(projectId);
    if (custom.length === 0) return null;
    const answers = getAclaracionesStore().get(projectId).items;
    const respondidas = custom.filter((query) => answers.some((answer) => answer.queryId === query.id && !answer.stillOpen)).length;
    return { registradas: custom.length, respondidas };
  },
};
