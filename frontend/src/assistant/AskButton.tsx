import { Sparkles } from 'lucide-react';
import { TEXTS } from './texts';
import { ASSISTANT_BUTTON_ID, ASSISTANT_PANEL_ID, useAssistantStore } from './store';
import './assistant.css';

/** «Preguntar» in the app header: opens or closes the assistant column of the editor. */
export function AskButton() {
  const isOpen = useAssistantStore((state) => state.isOpen);
  const toggle = useAssistantStore((state) => state.toggle);

  return (
    <button
      id={ASSISTANT_BUTTON_ID}
      type="button"
      className="gw-btn gw-btn--sm gw-ask"
      aria-expanded={isOpen}
      aria-controls={ASSISTANT_PANEL_ID}
      data-testid="assistant_toggle"
      onClick={toggle}
    >
      <Sparkles aria-hidden="true" />
      {TEXTS.toggle}
    </button>
  );
}

/** The place of «Preguntar» on the views that do not have it: same size, invisible, out of the focus order. */
export function AskButtonSpace() {
  return (
    <span className="gw-btn gw-btn--sm gw-ask gw-ask--space" aria-hidden="true" data-testid="assistant_toggle_space">
      <Sparkles aria-hidden="true" />
      {TEXTS.toggle}
    </span>
  );
}
