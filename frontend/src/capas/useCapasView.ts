import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { useApi } from '../api/context';
import { usePages } from '../api/queries';
import { evaluarCruces } from './cruces';
import { IDENTITY } from '../vista3d/building/similarity';
import { baseOfSheet, layersOf, placementOf, resolveSheets, type SheetLayer } from './resolve';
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

/** The layers that go over the shown sheet: every sheet of its group (its base included) but itself. */
export function useOverlays(projectId: string, pageId: string) {
  const { sheets, capas, loaded } = useSheetLayers(projectId);
  return useMemo(() => {
    const current = sheets.get(pageId);
    const baseId = current ? baseOfSheet(current) : null;
    const base = baseId ? sheets.get(baseId) : undefined;
    if (!current || !base) return { sheets, capas, loaded, current, base: undefined, members: [] as SheetLayer[], toBase: () => IDENTITY };
    const toBase = (sheet: SheetLayer) => (sheet.discipline === 'arquitectura' ? IDENTITY : (placementOf(sheet, sheets)?.transform ?? IDENTITY));
    const members = [base, ...layersOf(base.page.id, sheets)].filter((sheet) => sheet.page.id !== pageId);
    return { sheets, capas, loaded, current, base, members, toBase };
  }, [sheets, capas, loaded, pageId]);
}
