import { Maximize, Minus, Plus } from 'lucide-react';
import { keepFocus } from './keepFocus';
import { ZOOM_MAX, ZOOM_MIN, zoomPercent } from './zoom';

type Props = {
  zoom: number;
  onZoomIn: () => void;
  onZoomOut: () => void;
  /** Back to the whole sheet. */
  onFit: () => void;
};

/**
 * Floating zoom control of the plan, bottom left. 100 % is the whole sheet fitted to the window.
 *
 * At a limit the button is marked `aria-disabled` and ignores the click, instead of
 * `disabled`: a disabled button drops the focus to the page, and from there the space
 * bar would start panning.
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
      <span className="gw-viewer__sep" aria-hidden="true" />
      <button
        type="button"
        className="gw-viewer__tool"
        title="Ajustar el plano a la ventana"
        onMouseDown={keepFocus}
        onClick={onFit}
      >
        <Maximize aria-hidden="true" />
        Ajustar
      </button>
    </div>
  );
}
