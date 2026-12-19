import { useQueries } from '@tanstack/react-query';
import { useMemo } from 'react';
import { useApi } from '../api/context';
import { queryKeys } from '../api/queries';
import type { LevelLift } from '../vista3d/building/liftBuilding';
import type { Level } from '../vista3d/building/types';
import { IDENTITY } from '../vista3d/building/similarity';
import { isInstallation } from './disciplines';
import { baseOfSheet, layersOf, placementOf, runHeight } from './resolve';
import { runsOf, type Run } from './runs';
import { useSheetLayers } from './useCapasView';

/**
 * The runs to draw in the 3D view: those of the installation sheets of the shown sheet's level (hoja), or of every
 * level of the building (edificio). They are asked from the same takeoff cache as the editor.
 */
export function useRuns(projectId: string, mode: { kind: 'hoja'; pageId: string } | { kind: 'edificio'; levels: Level[]; lifts: LevelLift[] | undefined }) {
  const api = useApi();
  const { sheets, capas } = useSheetLayers(projectId);
  // The installation sheets that matter: the shown one with its level mates, or those of the level bases.
  const wanted = useMemo(() => {
    const bases = mode.kind === 'hoja' ? [sheets.get(mode.pageId)].flatMap((sheet) => (sheet ? [baseOfSheet(sheet)] : [])) : mode.levels.map((level) => level.pageId);
    return [...new Set(bases)].flatMap((baseId) => (baseId ? layersOf(baseId, sheets).filter((sheet) => isInstallation(sheet.discipline)) : []));
  }, [sheets, mode]);
  const takeoffs = useQueries({ queries: wanted.map((sheet) => ({ queryKey: queryKeys.takeoff(sheet.page.id), queryFn: () => api.getTakeoff(sheet.page.id) })) });
  const loaded = takeoffs.map((query) => query.data);
  const stamp = takeoffs.map((query) => query.dataUpdatedAt).join(",");

  return useMemo<Run[]>(() => {
    const runs: Run[] = [];
    wanted.forEach((sheet, index) => {
      const data = loaded[index];
      const base = sheet.baseId ? sheets.get(sheet.baseId) : null;
      const placement = placementOf(sheet, sheets);
      if (!data || !base || !placement) return;
      const common = { page: sheet.page, discipline: sheet.discipline, shapes: data.shapes, toBase: placement.transform, base: base.page, height: runHeight(sheet.discipline, capas.state) };
      if (mode.kind === 'hoja') {
        // Only the sheet shown or its architecture: the layers of its level.
        const shown = sheets.get(mode.pageId);
        if (shown && baseOfSheet(shown) === base.page.id) runs.push(...runsOf(common));
        return;
      }
      mode.levels.filter((level) => level.pageId === base.page.id).forEach((level) => {
        const lift = mode.lifts?.find((candidate) => candidate.levelId === level.id);
        if (lift) runs.push(...runsOf({ ...common, place: lift.transform ?? IDENTITY, elevation: level.elevation }).map((run) => ({ ...run, id: `${level.id}:${run.id}` })));
      });
    });
    return runs;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wanted, sheets, capas.state, mode, stamp]);
}
