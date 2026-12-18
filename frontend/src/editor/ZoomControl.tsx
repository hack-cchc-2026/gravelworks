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

/** Floating zoom control of the plan, bottom left. 100 % is the whole sheet fitted to the window. */
export function ZoomControl({ zoom, onZoomIn, onZoomOut, onFit }: Props) {
  return (
    <div className="gw-viewer__zoom" role="group" aria-label="Zoom del plano">
      <button
        type="button"
        className="gw-viewer__tool gw-viewer__tool--icon"
        aria-label="Alejar"
        title="Alejar"
        disabled={zoom <= ZOOM_MIN}
        onMouseDown={keepFocus}
        onClick={onZoomOut}
      >
        <Minus aria-hidden="true" />
      </button>
      <span className="gw-viewer__zoom-value gw-num">{zoomPercent(zoom)} %</span>
      <button
        type="button"
        className="gw-viewer__tool gw-viewer__tool--icon"
        aria-label="Acercar"
        title="Acercar"
        disabled={zoom >= ZOOM_MAX}
        onMouseDown={keepFocus}
        onClick={onZoomIn}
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
