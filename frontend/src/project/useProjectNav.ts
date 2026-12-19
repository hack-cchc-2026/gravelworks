import { useLocation, useMatches } from 'react-router-dom';
import { availableOverview, availableStages, stageOfPath, type AvailableStage, type ProjectRouteHandle, type Stage, type StageTab } from './stages';

/** The stages that have a route in this router, and the one the current path belongs to. */
export function useProjectNav(): { overview: StageTab | null; stages: AvailableStage[]; current: AvailableStage | null } {
  const { pathname } = useLocation();
  const matches = useMatches();
  const handle = matches.map((match) => match.handle as Partial<ProjectRouteHandle> | undefined).find((h) => h?.tabs !== undefined);
  const segments = handle?.tabs ?? [];
  const stages = availableStages(segments);
  const stage = stageOfPath(pathname, stages);
  return { overview: availableOverview(segments), stages, current: stages.find((s) => s.id === stage?.id) ?? null };
}

/** The stage of the screen on the path, for what is not drawn by the project head (the assistant). Null outside a project. */
export function useCurrentStage(): Stage | null {
  return stageOfPath(useLocation().pathname);
}
