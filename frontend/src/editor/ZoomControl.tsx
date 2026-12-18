import { Minus, Plus, Scan } from 'lucide-react';
import { useContext } from 'react';
import { keepFocus } from './keepFocus';
import { PlanZoomContext } from './zoomContext';
import { ZOOM_MAX, ZOOM_MIN, zoomPercent } from './zoom';

type Props = {
  zoom: number;
  onZoomIn: () => void;
  onZoomOut: () => void;
  /** Back to the whole sheet. */
  onFit: () => void;
};

/**
 * Zoom of the plan, at the end of the plan toolbar. 100 % is the whole sheet fitted to the canvas.
 *
 * At a limit the button is marked `aria-disabled` and ignores the click, instead of
 * `disabled`: a disabled button drops the focus to the page, and from there the space
 * bar would start panning. On a narrow canvas the percentage is only hidden from sight
 * (editor.css), so a screen reader still reads it inside the group.
 */
export function ZoomControl({ zoom, onZoomIn, onZoomOut, onFit }: Props) {
  const atMin = zoom <= ZOOM_MIN;
  const atMax = zoom >= ZOOM_MAX;
  return (
    <div className="gw-viewer__zoom" role="group" aria-label="Zoom del plano">
      <button
        type="button"
        className="gw-viewer__tool gw-viewer__tool--icon"
        aria-label="Alejar"
        title="Alejar"
        aria-disabled={atMin}
        onMouseDown={keepFocus}
        onClick={atMin ? undefined : onZoomOut}
      >
        <Minus aria-hidden="true" />
      </button>
      <span className="gw-viewer__zoom-value gw-num">{zoomPercent(zoom)} %</span>
      <button
        type="button"
        className="gw-viewer__tool gw-viewer__tool--icon"
        aria-label="Acercar"
        title="Acercar"
        aria-disabled={atMax}
        onMouseDown={keepFocus}
        onClick={atMax ? undefined : onZoomIn}
      >
        <Plus aria-hidden="true" />
      </button>
      <button
        type="button"
        className="gw-viewer__tool gw-viewer__tool--icon"
        aria-label="Ajustar"
        title="Ajustar el plano a la ventana"
        onMouseDown={keepFocus}
        onClick={onFit}
      >
        <Scan aria-hidden="true" />
      </button>
    </div>
  );
}

/**
 * The zoom of the plan inside the toolbar, behind a separator. Renders nothing outside
 * the canvas: the toolbar is also shown while the image loads.
 */
export function ToolbarZoom() {
  const zoom = useContext(PlanZoomContext);
  if (!zoom) return null;
  return (
    <>
      <span className="gw-viewer__sep" aria-hidden="true" />
      <ZoomControl zoom={zoom.zoom} onZoomIn={zoom.zoomIn} onZoomOut={zoom.zoomOut} onFit={zoom.fit} />
    </>
  );
}
