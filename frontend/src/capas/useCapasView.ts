import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { useApi } from '../api/context';
import { usePages } from '../api/queries';
import { evaluarCruces } from './cruces';
import { resolveSheets, type SheetLayer } from './resolve';
import { useCapas } from './store';

/** The ready sheets of the project with their specialty, base and layer settings. */
export function useSheetLayers(projectId: string) {
  const pages = usePages(projectId);
  const capas = useCapas(projectId);
  const sheets = useMemo(() => resolveSheets((pages.data ?? []).filter((page) => page.status === 'ready'), capas.state), [pages.data, capas.state]);
  return { sheets, capas, loaded: pages.isSuccess };
}

export type { SheetLayer };

/** The cruce of every pavement sheet with its architecture; asks again when the editor opens or the layers change. */
export function useCruces(projectId: string, enabled: boolean) {
  const api = useApi();
  const { state } = useCapas(projectId);
  return useQuery({
    queryKey: ['capas', 'cruces', projectId, state],
    queryFn: () => evaluarCruces(projectId, api),
    enabled,
    refetchOnMount: 'always',
  });
}
