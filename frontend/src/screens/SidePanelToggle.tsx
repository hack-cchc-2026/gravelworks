import { PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { useEditorLayoutStore, useSidePanelShortcut } from './editorLayout';

export const SIDE_PANEL_ID = 'gw-editor-side';

/** Hides or shows the conditions panel; also with `[`. */
export function SidePanelToggle() {
  const sideHidden = useEditorLayoutStore((state) => state.sideHidden);
  const toggleSide = useEditorLayoutStore((state) => state.toggleSide);
  useSidePanelShortcut();
  const label = sideHidden ? 'Mostrar partidas' : 'Ocultar partidas';

  return (
    <button
      type="button"
      className="gw-icon-btn gw-icon-btn--sm gw-editor__side-toggle"
      aria-label={label}
      title={`${label} ([)`}
      aria-expanded={!sideHidden}
      aria-controls={SIDE_PANEL_ID}
      onClick={toggleSide}
    >
      {sideHidden ? <PanelLeftOpen aria-hidden="true" /> : <PanelLeftClose aria-hidden="true" />}
    </button>
  );
}
