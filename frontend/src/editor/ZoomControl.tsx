import { File, Focus, Maximize, Minimize, Minus, Plus } from 'lucide-react';
import { useContext } from 'react';
import { fullscreenAvailable, toggleFullscreen, useFullscreenActive } from './fullscreen';
import { keepFocus } from './keepFocus';
import { ZOOM_MAX, ZOOM_MIN, zoomPercent } from './zoom';
import { PlanZoomContext } from './zoomContext';

type Props = {
  zoom: number;
  onZoomIn: () => void;
  onZoomOut: () => void;
  /** «Ajustar»: the content of the sheet (its measurements or its ink). */
  onFit: () => void;
  /** «Ver hoja completa»: back to the whole sheet. Without it, no button. */
  onFitSheet?: () => void;
};

/**
 * Zoom of the plan, top to bottom: +, the percentage, −, «Ajustar» (the content: what is
 * measured, or the drawing without the blank paper) and «Ver hoja completa». 100 % is the
 * whole sheet fitted to the canvas.
 *
 * At a limit the button is marked `aria-disabled` and ignores the click, instead of
 * `disabled`: a disabled button drops the focus to the page, and from there the space
 * bar would start panning.
 */
export function ZoomControl({ zoom, onZoomIn, onZoomOut, onFit, onFitSheet }: Props) {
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
      {/* One line, no space: «100%» fits a 32 px button's width; «2000%» takes the pill's padding. */}
      <span className="gw-viewer__zoom-value gw-num">{zoomPercent(zoom)}%</span>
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
        title="Ajustar al contenido de la hoja"
        onMouseDown={keepFocus}
        onClick={onFit}
      >
        <Focus aria-hidden="true" />
      </button>
      {onFitSheet && (
        <button
          type="button"
          className="gw-viewer__tool gw-viewer__tool--icon"
          aria-label="Ver hoja completa"
          title="Ver hoja completa"
          onMouseDown={keepFocus}
          onClick={onFitSheet}
        >
          <File aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

/**
 * «Pantalla completa» for the whole page: only the browser's bars go away, so the app's top bar
 * («Preguntar», search, help) and the toasts stay. Behind a separator. Not shown where the
 * browser does not allow it. Esc leaves full screen on its own.
 */
export function FullscreenButton() {
  const active = useFullscreenActive();
  const enabled = fullscreenAvailable();
  if (!enabled) return null;
  const label = active ? 'Salir de pantalla completa' : 'Pantalla completa';
  return (
    <>
      <span className="gw-viewer__sep" aria-hidden="true" />
      <button
        type="button"
        className="gw-viewer__tool gw-viewer__tool--icon"
        aria-label={label}
        title={`${label} (F)`}
        onMouseDown={keepFocus}
        onClick={toggleFullscreen}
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
      <span className="gw-viewer__sep" aria-hidden="true" />
      <ZoomControl zoom={zoom.zoom} onZoomIn={zoom.zoomIn} onZoomOut={zoom.zoomOut} onFit={zoom.fit} onFitSheet={zoom.fitSheet} />
      <FullscreenButton />
    </div>
  );
}
