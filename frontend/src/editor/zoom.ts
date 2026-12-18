import type { ScreenPoint, Size } from './fit';

export const ZOOM_MIN = 1;
export const ZOOM_MAX = 20;
/** Each click on the zoom buttons multiplies or divides the zoom by this. */
export const ZOOM_BUTTON_STEP = 1.1;

const SNAP = 1e-6;
const LINE_HEIGHT_PX = 16;
/** One wheel event never changes the zoom by more than this. */
export const WHEEL_MAX_FACTOR = 1.15;
/** What a whole notch of a mouse wheel adds: the curve below levels off here. */
const WHEEL_NOTCH_STEP = 0.11;
/** Pixels over which the curve bends. NOTCH_STEP / BEND_PX is the slope at zero: 1 % per pixel. */
const WHEEL_BEND_PX = 11;

/** Zoom 1 is the whole sheet fitted; `scroll` is the offset of the native scroll container. */
export type ViewState = { zoom: number; scroll: ScreenPoint };

/** Clamps to the range and absorbs the float residue of repeated steps at both ends. */
export function clampZoom(zoom: number): number {
  if (!(zoom > ZOOM_MIN + SNAP)) return ZOOM_MIN;
  if (zoom > ZOOM_MAX - SNAP) return ZOOM_MAX;
  return zoom;
}

/** Vertical wheel delta in pixels, whatever unit the browser reports (pixels, lines or pages). */
export function wheelDeltaPx(event: { deltaY: number; deltaMode: number }, pageHeight: number): number {
  if (event.deltaMode === 1) return event.deltaY * LINE_HEIGHT_PX;
  if (event.deltaMode === 2) return event.deltaY * pageHeight;
  return event.deltaY;
}

/**
 * Multiplier of the zoom for one wheel event: above 1 for a negative delta (zoom in).
 * One continuous curve for every device: 1 + 0.11 * (1 - e^(-|delta| / 11)).
 * The small deltas of a trackpad pinch change the zoom by about 1 % per pixel, which is
 * the pace of the fingers, and it levels off at 11 % for the notch of a mouse wheel,
 * whether the browser reports it as 100 pixels or as 3 lines.
 */
export function wheelZoomFactor(deltaPx: number): number {
  const size = Math.abs(deltaPx);
  if (!(size > 0)) return 1;
  const step = WHEEL_NOTCH_STEP * (1 - Math.exp(-size / WHEEL_BEND_PX));
  const factor = Math.min(1 + step, WHEEL_MAX_FACTOR);
  return deltaPx < 0 ? factor : 1 / factor;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), Math.max(min, max));
}

/**
 * Changes the zoom keeping the plan point under `pointer` (container pixels) where it is:
 * o' = (o + p) * s'/s - p on each axis, clamped to the scrollable range.
 * The content measures `container` × zoom; `visible` is the container minus its scrollbars.
 * At the minimum zoom the scroll returns to the origin.
 */
export function zoomAt(
  view: ViewState,
  pointer: ScreenPoint,
  nextZoom: number,
  container: Size,
  visible: Size = container,
): ViewState {
  const zoom = clampZoom(nextZoom);
  if (zoom === view.zoom) return view;
  if (zoom === ZOOM_MIN) return { zoom, scroll: { x: 0, y: 0 } };
  const ratio = zoom / view.zoom;
  return {
    zoom,
    scroll: {
      x: clamp((view.scroll.x + pointer.x) * ratio - pointer.x, 0, container.width * zoom - visible.width),
      y: clamp((view.scroll.y + pointer.y) * ratio - pointer.y, 0, container.height * zoom - visible.height),
    },
  };
}

/** 1 → 100, 1.21 → 121. */
export function zoomPercent(zoom: number): number {
  return Math.round(zoom * 100);
}
