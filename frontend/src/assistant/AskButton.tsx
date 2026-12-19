import { Sparkles } from 'lucide-react';
import { TEXTS } from './texts';
import { ASSISTANT_BUTTON_ID, ASSISTANT_PANEL_ID, useAssistantStore } from './store';
import './assistant.css';

/**
 * «Preguntar» in the app header: opens or closes the assistant column of the editor.
 * On a phone-wide bar only the icon shows (app/shell.css), so the name also goes in aria-label.
 */
export function AskButton() {
  const isOpen = useAssistantStore((state) => state.isOpen);
  const toggle = useAssistantStore((state) => state.toggle);

  return (
    <button
      id={ASSISTANT_BUTTON_ID}
      type="button"
      className="gw-btn gw-btn--sm gw-ask"
      aria-label={TEXTS.toggle}
      aria-expanded={isOpen}
      aria-controls={ASSISTANT_PANEL_ID}
      data-testid="assistant_toggle"
      onClick={toggle}
    >
      <Sparkles aria-hidden="true" />
      <span className="gw-ask__label">{TEXTS.toggle}</span>
    </button>
  );
}
