import { useLocation, useMatches, useParams } from 'react-router-dom';
import { useCartera } from '../cartera/store';
import { useCadena } from '../inmobiliaria/store';
import {
  availableOverview,
  availableStages,
  DESARROLLAR_STAGE,
  stageOfPath,
  STAGES,
  type AvailableStage,
  type DevelopStageId,
  type ProjectRouteHandle,
  type Stage,
  type StageId,
  type StageTab,
} from './stages';

type NavStageId = StageId | DevelopStageId;

/**
 * The stages that have a route in this router, and the one the current path belongs to. A project that was awarded (in the
 * portfolio) or already has a chain of the developer also shows «Desarrollar»: the rest of the projects keep three stages.
 */
export function useProjectNav(): { overview: StageTab | null; stages: AvailableStage<NavStageId>[]; current: AvailableStage<NavStageId> | null } {
  const { pathname } = useLocation();
  const { projectId = '' } = useParams();
  const matches = useMatches();
  const { projects } = useCartera();
  const { cadena } = useCadena(projectId);
  const handle = matches.map((match) => match.handle as Partial<ProjectRouteHandle> | undefined).find((h) => h?.tabs !== undefined);
  const segments = handle?.tabs ?? [];
  const onDevelop = stageOfPath(pathname, [DESARROLLAR_STAGE]) !== null;
  const developer = cadena !== null || projects[projectId]?.estado === 'adjudicada' || onDevelop;
  const all: readonly Stage<NavStageId>[] = developer ? [...STAGES, DESARROLLAR_STAGE] : STAGES;
  const stages = availableStages<NavStageId>(segments, all);
  const stage = stageOfPath<NavStageId>(pathname, stages);
  return { overview: availableOverview(segments), stages, current: stages.find((s) => s.id === stage?.id) ?? null };
}

/** The stage of the screen on the path, for what is not drawn by the project head (the assistant). Null outside a project. */
export function useCurrentStage(): Stage | null {
  return stageOfPath(useLocation().pathname);
}
