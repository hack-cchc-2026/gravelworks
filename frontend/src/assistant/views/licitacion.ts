import type { ViewAgentContext } from '../viewAgent/types';
import { useItemizadoView } from './itemizado';

/** The licitación is a page of the itemizado: it answers with the same data, under the Analista de bases. */
export function useLicitacionView(projectId: string): ViewAgentContext {
  return { ...useItemizadoView(projectId), id: 'licitacion', name: 'Licitación' };
}
