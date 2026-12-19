import { Focus, Maximize, Minimize, Minus, Plus } from 'lucide-react';
import { useCallback, useContext, useRef } from 'react';
import { fullscreenAvailable, useFullscreen } from './fullscreen';
import { keepFocus } from './keepFocus';
import { ZOOM_MAX, ZOOM_MIN, zoomPercent } from './zoom';
import { PlanZoomContext } from './zoomContext';

type Props = {
  zoom: number;
  onZoomIn: () => void;
  onZoomOut: () => void;
  /** Back to the whole sheet. */
  onFit: () => void;
};

/**
 * Zoom of the plan, top to bottom: +, the percentage, −, and «Ajustar». 100 % is the whole
 * sheet fitted to the canvas.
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
        aria-label="Acercar"
        title="Acercar"
        aria-disabled={atMax}
        onMouseDown={keepFocus}
        onClick={atMax ? undefined : onZoomIn}
      >
        <Plus aria-hidden="true" />
      </button>
      {/* Wraps at its space: the number over «%», so 2000 % fits the width of the rail. */}
      <span className="gw-viewer__zoom-value gw-num">{zoomPercent(zoom)} %</span>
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
      <button
        type="button"
        className="gw-viewer__tool gw-viewer__tool--icon"
        aria-label="Ajustar"
        title="Ajustar el plano a la ventana"
        onMouseDown={keepFocus}
        onClick={onFit}
      >
        <Focus aria-hidden="true" />
      </button>
    </div>
  );
}

/**
 * «Pantalla completa» for the whole editor (side panel and assistant included; the app
 * header and the browser's bars go away), behind a separator. Not shown where the browser
 * does not allow it. Esc leaves full screen on its own.
 */
export function FullscreenButton() {
  const ref = useRef<HTMLButtonElement>(null);
  const enabled = fullscreenAvailable();
  const getTarget = useCallback(() => ref.current?.closest('.gw-editor') ?? ref.current?.closest('.gw-viewer') ?? null, []);
  const { active, toggle } = useFullscreen(getTarget, enabled);
  if (!enabled) return null;
  const label = active ? 'Salir de pantalla completa' : 'Pantalla completa';
  return (
    <>
      <span className="gw-viewer__sep" aria-hidden="true" />
      <button
        ref={ref}
        type="button"
        className="gw-viewer__tool gw-viewer__tool--icon"
        aria-label={label}
        title={`${label} (F)`}
        onMouseDown={keepFocus}
        onClick={toggle}
      >
        {active ? <Minimize aria-hidden="true" /> : <Maximize aria-hidden="true" />}
      </button>
    </>
  );
}

/**
 * The zoom and full screen, as the lower pill of the plan rail (Toolbar's `after`), joined to the
 * tools above it behind a separator. Renders nothing outside the canvas (while the image loads or
 * after it failed): there is nothing to zoom.
 */
export function ToolbarZoom() {
  const zoom = useContext(PlanZoomContext);
  if (!zoom) return null;
  return (
    <div className="gw-viewer__pill gw-viewer__pill--zoom">
      <span className="gw-viewer__sep gw-viewer__sep--join" aria-hidden="true" />
      <ZoomControl zoom={zoom.zoom} onZoomIn={zoom.zoomIn} onZoomOut={zoom.zoomOut} onFit={zoom.fit} />
      <FullscreenButton />
    </div>
  );
}
