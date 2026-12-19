import { useEffect } from 'react';
import { create } from 'zustand';
import { headingOf, titleOf, type ViewAgentContext, type ViewSummary } from './types';

/**
 * The view that is on screen and what it can answer. The panel reads the summary (which only changes when the view or
 * its questions change); the answers are read from the latest context when a question is asked, so they always see
 * the data of that moment.
 */
type RegistryState = { view: ViewSummary | null };

export const useViewAgentStore = create<RegistryState>()(() => ({ view: null }));

let latest: ViewAgentContext | null = null;

/** The context of the view that is open, as of its last render. */
export function currentViewContext(): ViewAgentContext | null {
  return latest;
}

function summaryOf(context: ViewAgentContext): ViewSummary {
  return {
    id: context.id,
    name: context.name,
    title: titleOf(context),
    heading: headingOf(context),
    projectId: context.projectId,
    labels: context.questions.map((question) => question.label),
  };
}

function sameSummary(a: ViewSummary | null, b: ViewSummary): boolean {
  return a !== null && a.id === b.id && a.name === b.name && a.title === b.title && a.heading === b.heading && a.projectId === b.projectId && a.labels.join('\n') === b.labels.join('\n');
}

/**
 * Registers the context of the view that calls it, for as long as the view is mounted. A view calls it once, in one
 * line: `useViewAgent(useItemizadoView(projectId))`. The context is a new object at each render (its answers close over
 * the data), so it is read each time and never put in a dependency list.
 */
export function useViewAgent(context: ViewAgentContext): void {
  useEffect(() => {
    latest = context;
    const summary = summaryOf(context);
    if (!sameSummary(useViewAgentStore.getState().view, summary)) useViewAgentStore.setState({ view: summary });
  });

  const { id } = context;
  useEffect(
    () => () => {
      // Only the view that is still the current one leaves: another may have registered first.
      if (latest?.id === id) {
        latest = null;
        useViewAgentStore.setState({ view: null });
      }
    },
    [id],
  );
}

/** For tests: no view registered. */
export function resetViewAgent(): void {
  latest = null;
  useViewAgentStore.setState({ view: null });
}
