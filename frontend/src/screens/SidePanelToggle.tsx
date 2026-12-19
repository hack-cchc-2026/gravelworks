import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useEditorLayoutStore, useSidePanelShortcut } from './editorLayout';

export const SIDE_PANEL_ID = 'gw-editor-side';

/**
 * Hides or shows the conditions panel; also with `[`. A half-circle tab on the left edge of
 * the canvas, just below the title pill: on the border with the panel when it is shown, near
 * the window edge when it is hidden.
 */
export function SidePanelToggle() {
  const sideHidden = useEditorLayoutStore((state) => state.sideHidden);
  const toggleSide = useEditorLayoutStore((state) => state.toggleSide);
  useSidePanelShortcut();
  const label = sideHidden ? 'Mostrar partidas' : 'Ocultar partidas';

  return (
    <button
      type="button"
      className="gw-editor__edge-tab"
      aria-label={label}
      title={`${label} ([)`}
      aria-expanded={!sideHidden}
      aria-controls={SIDE_PANEL_ID}
      onClick={toggleSide}
    >
      {sideHidden ? <ChevronRight aria-hidden="true" /> : <ChevronLeft aria-hidden="true" />}
    </button>
  );
}
