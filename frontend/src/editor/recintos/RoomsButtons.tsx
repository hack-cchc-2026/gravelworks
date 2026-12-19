import { Table2, Tag } from 'lucide-react';
import { keepFocus } from '../keepFocus';
import { useRoomsUi } from './uiStore';

export const ROOMS_PANEL_ID = 'gw-rooms-panel';

/**
 * Two buttons of the plan rail: «Rótulos» shows or hides the label inside each room, and
 * «Cuadro de superficies» opens or closes the table. Both read as pressed while on, like the tools.
 */
export function RoomsButtons() {
  const labelsOn = useRoomsUi((state) => state.labelsOn);
  const panelOpen = useRoomsUi((state) => state.panelOpen);
  const toggleLabels = useRoomsUi((state) => state.toggleLabels);
  const togglePanel = useRoomsUi((state) => state.togglePanel);

  return (
    <>
      <button
        type="button"
        className="gw-viewer__tool gw-viewer__tool--icon"
        aria-label="Rótulos"
        aria-pressed={labelsOn}
        title={labelsOn ? 'Ocultar los rótulos de los recintos' : 'Mostrar el nombre, las medidas y los m² de cada recinto'}
        onMouseDown={keepFocus}
        onClick={toggleLabels}
      >
        <Tag aria-hidden="true" />
      </button>
      <button
        type="button"
        className="gw-viewer__tool gw-viewer__tool--icon"
        aria-label="Cuadro de superficies"
        aria-pressed={panelOpen}
        aria-controls={panelOpen ? ROOMS_PANEL_ID : undefined}
        title="Cuadro de superficies, puertas y ventanas"
        onMouseDown={keepFocus}
        onClick={togglePanel}
      >
        <Table2 aria-hidden="true" />
      </button>
    </>
  );
}
