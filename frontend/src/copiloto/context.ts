import { useLocation } from 'react-router-dom';
import { create } from 'zustand';
import type { CopilotoContext } from '../api/copilotoProyecto';
import { useAssistantStore } from '../assistant/store';

/**
 * Where the copiloto of the project answers (reference spec 013, «Decisión de interfaz»): the views with copiloto
 * tools, read from the route. Anywhere else the side panel stays the agent of the view, as before.
 */
export type CopilotoRoute = { view: 'cubicacion'; revisionId?: string } | { view: 'propuesta' } | { view: 'itemizado' };

const ROUTE = /^\/projects\/[^/]+\/(cubicacion|propuesta|itemizado)(?:\/([^/?#]+))?\/?$/;

export function copilotoRouteOf(pathname: string): CopilotoRoute | null {
  const match = ROUTE.exec(pathname);
  if (!match) return null;
  const [, section, rest] = match;
  if (section === 'propuesta') return rest ? null : { view: 'propuesta' };
  // The itemizado shows the study valued by the backend: where the person budgets again. Not the licitación page.
  if (section === 'itemizado') return rest ? null : { view: 'itemizado' };
  if (!rest || rest === 'nueva') return { view: 'cubicacion' };
  try {
    return { view: 'cubicacion', revisionId: decodeURIComponent(rest) };
  } catch {
    return null;
  }
}

/**
 * On a revision of the cubicación the page shows both the revision and its study (publication and partidas): the
 * person chooses which one the copiloto talks about. The study is the same for every revision.
 */
export type CopilotoFocus = 'cubicacion' | 'estudio';

type CopilotoUiState = { focus: CopilotoFocus; setFocus: (focus: CopilotoFocus) => void };

export const useCopilotoUiStore = create<CopilotoUiState>()((set) => ({
  focus: 'cubicacion',
  setFocus: (focus) => set({ focus }),
}));

/** Opens the side panel on the copiloto, talking about `focus`. */
export function openCopiloto(focus: CopilotoFocus): void {
  useCopilotoUiStore.getState().setFocus(focus);
  useAssistantStore.getState().open();
}

/** For tests. */
export function resetCopilotoUi(): void {
  useCopilotoUiStore.setState({ focus: 'cubicacion' });
}

/** The context the next message carries, or null where the copiloto does not answer. */
export function contextOf(route: CopilotoRoute | null, focus: CopilotoFocus): CopilotoContext | null {
  if (!route) return null;
  if (route.view === 'propuesta') return { view: 'propuesta' };
  if (route.view === 'itemizado') return { view: 'estudio' };
  // Without a revision the cubicación has nothing of its own to read (contract 05: 422): the project is read.
  if (!route.revisionId) return { view: 'otro' };
  return focus === 'estudio' ? { view: 'estudio', revision_id: route.revisionId } : { view: 'cubicacion', revision_id: route.revisionId };
}

export function useCopilotoRoute(): CopilotoRoute | null {
  return copilotoRouteOf(useLocation().pathname);
}

/** The words of the context chip: «Cubicación · Revisión 2», «Estudio», «Propuesta». */
export function chipLabel(context: CopilotoContext, revisionNumber: number | undefined): string {
  if (context.view === 'estudio') return 'Estudio';
  if (context.view === 'propuesta') return 'Propuesta';
  if (context.view === 'cubicacion') return revisionNumber !== undefined ? `Cubicación · Revisión ${revisionNumber}` : 'Cubicación';
  return 'Cubicación';
}
