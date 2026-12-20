import { Sparkles } from 'lucide-react';
import { useInRouterContext, useLocation } from 'react-router-dom';
import { copilotoRouteOf } from '../copiloto/context';
import { usePendingProposals } from '../copiloto/queries';
import { TEXTS } from './texts';
import { ASSISTANT_BUTTON_ID, ASSISTANT_PANEL_ID, useAssistantStore } from './store';
import './assistant.css';

const PROJECT = /^\/projects\/([^/]+)/;

/**
 * «Preguntar» in the app header: opens or closes the assistant column of the view. It is the only way in to the
 * assistant and the copiloto (INI-108): on the views with copiloto it also counts the proposals waiting for the person.
 * On a phone-wide bar only the icon shows (app/shell.css), so the name also goes in aria-label.
 */
export function AskButton() {
  return useInRouterContext() ? <RoutedAskButton /> : <AskButtonView pending={0} />;
}

function RoutedAskButton() {
  const { pathname } = useLocation();
  const projectId = copilotoRouteOf(pathname) ? PROJECT.exec(pathname)?.[1] : undefined;
  return projectId ? <CopilotoAskButton projectId={decodeURIComponent(projectId)} /> : <AskButtonView pending={0} />;
}

function CopilotoAskButton({ projectId }: { projectId: string }) {
  return <AskButtonView pending={usePendingProposals(projectId)} />;
}

function AskButtonView({ pending }: { pending: number }) {
  const isOpen = useAssistantStore((state) => state.isOpen);
  const toggle = useAssistantStore((state) => state.toggle);
  const waiting = pending === 1 ? '1 propuesta pendiente' : `${pending} propuestas pendientes`;

  return (
    <button
      id={ASSISTANT_BUTTON_ID}
      type="button"
      className="gw-btn gw-btn--sm gw-ask"
      aria-label={pending > 0 ? `${TEXTS.toggle} (${waiting})` : TEXTS.toggle}
      aria-expanded={isOpen}
      aria-controls={ASSISTANT_PANEL_ID}
      title={pending > 0 ? waiting : undefined}
      data-testid="assistant_toggle"
      onClick={toggle}
    >
      <Sparkles aria-hidden="true" />
      <span className="gw-ask__label">{TEXTS.toggle}</span>
      {pending > 0 && (
        <span className="gw-ask__count gw-num" aria-hidden="true" data-testid="copiloto_pending">
          {pending}
        </span>
      )}
    </button>
  );
}
