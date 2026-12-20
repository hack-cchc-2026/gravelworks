import { Sparkles, X } from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import { ASSISTANT_PANEL_ID, useAssistantStore } from '../assistant/store';
import './copiloto.css';
import { useCopilotoHistory } from './queries';

/** Set once the person closed the first-time hint or opened the copiloto: the hint never shows again. */
export const HINT_SEEN_KEY = 'gw-copiloto-hint-seen';

function hintSeen(): boolean {
  try {
    return localStorage.getItem(HINT_SEEN_KEY) === '1';
  } catch {
    return true;
  }
}

function markHintSeen(): void {
  try {
    localStorage.setItem(HINT_SEEN_KEY, '1');
  } catch {
    // Without storage the hint just shows again next time.
  }
}

/** Proposals still waiting for the person in the conversation of the project. */
function usePendingCount(projectId: string): number {
  // The same query the panel reads: no request of its own, no polling.
  const history = useCopilotoHistory(projectId);
  return history.data?.turns.reduce((sum, turn) => sum + turn.proposals.filter((proposal) => proposal.status === 'pending').length, 0) ?? 0;
}

/**
 * The way in to the copiloto that cannot be missed: a floating button at the bottom right of the views with copiloto
 * (cubicación, itemizado, propuesta). It opens the same side panel as «Preguntar» and hides while the panel is open.
 * The first time, a hint says what to ask; a count says how many proposals wait to be confirmed.
 */
export function CopilotoBubble({ projectId }: { projectId: string }) {
  const isOpen = useAssistantStore((s) => s.isOpen);
  const open = useAssistantStore((s) => s.open);
  const pending = usePendingCount(projectId);
  const [hint, setHint] = useState(() => !hintSeen());
  const hintId = useId();

  function closeHint() {
    markHintSeen();
    setHint(false);
  }

  // Opening the panel, from here or from «Preguntar», counts as having seen the hint.
  useEffect(() => {
    if (!hint) return;
    if (useAssistantStore.getState().isOpen) {
      markHintSeen();
      return;
    }
    return useAssistantStore.subscribe((state) => {
      if (!state.isOpen) return;
      markHintSeen();
      setHint(false);
    });
  }, [hint]);

  // Escape closes the hint wherever the focus is.
  useEffect(() => {
    if (!hint || isOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      markHintSeen();
      setHint(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [hint, isOpen]);

  if (isOpen) return null;
  // Seen with the panel open already: it does not come back when the panel closes.
  const showHint = hint && hintSeen() === false;

  const label = pending > 0 ? `Abrir el copiloto (${pending} ${pending === 1 ? 'propuesta pendiente' : 'propuestas pendientes'})` : 'Abrir el copiloto';
  return (
    <div className="gw-copiloto-fab">
      {showHint && (
        <div className="gw-copiloto-fab__hint" id={hintId} role="note">
          <p>Pregúntame qué falta para presupuestar</p>
          <button type="button" className="gw-icon-btn gw-icon-btn--sm" aria-label="Cerrar el aviso" title="Cerrar" onClick={closeHint}>
            <X aria-hidden="true" />
          </button>
        </div>
      )}
      <button
        type="button"
        className="gw-btn gw-btn--primary gw-copiloto-fab__button"
        aria-label={label}
        aria-expanded={false}
        aria-controls={ASSISTANT_PANEL_ID}
        aria-describedby={showHint ? hintId : undefined}
        data-testid="copiloto_bubble"
        onClick={open}
      >
        <Sparkles aria-hidden="true" />
        <span>Copiloto</span>
        {pending > 0 && (
          <span className="gw-copiloto-fab__count gw-num" aria-hidden="true" data-testid="copiloto_pending">
            {pending}
          </span>
        )}
      </button>
    </div>
  );
}
