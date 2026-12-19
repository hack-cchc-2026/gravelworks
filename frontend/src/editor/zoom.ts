import type { NormRect } from './contentBox';
import { FIT_BOTTOM, FIT_LEFT, FIT_RIGHT, FIT_TOP, type FitRect, type ScreenPoint, type Size } from './fit';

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

type Range = { min: number; max: number };

/**
 * The range of the scroll on each axis. Without `fit`, the scrollable range of the content
 * (`container` × zoom inside `visible`). With it, a drag's range: an edge of the sheet can come
 * as far as the middle of the visible area, no further. Panning always works, at the fitted
 * zoom too, and at any zoom part of the sheet stays on screen (zoomed far in, the margin
 * around the sheet is wider than that, so this range is not the content's).
 */
export function scrollRange(container: Size, visible: Size, zoom: number, fit?: FitRect): { x: Range; y: Range } {
  const axis = (size: number, shown: number, offset: number, sheet: number): Range =>
    fit
      ? { min: offset * zoom - shown / 2, max: (offset + sheet) * zoom - shown / 2 }
      : { min: 0, max: Math.max(size * zoom - shown, 0) };
  return {
    x: axis(container.width, visible.width, fit?.offset.x ?? 0, fit?.width ?? 0),
    y: axis(container.height, visible.height, fit?.offset.y ?? 0, fit?.height ?? 0),
  };
}

/**
 * Changes the zoom keeping the plan point under `pointer` (container pixels) where it is:
 * o' = (o + p) * s'/s - p on each axis, clamped to the scrollable range (a drag's, with `fit`).
 * The content measures `container` × zoom; `visible` is the container minus its scrollbars.
 * At the minimum zoom the scroll returns to the origin.
 */
export function zoomAt(
  view: ViewState,
  pointer: ScreenPoint,
  nextZoom: number,
  container: Size,
  visible: Size = container,
  fit?: FitRect,
): ViewState {
  const zoom = clampZoom(nextZoom);
  if (zoom === view.zoom) return view;
  if (zoom === ZOOM_MIN) return { zoom, scroll: { x: 0, y: 0 } };
  const ratio = zoom / view.zoom;
  const range = scrollRange(container, visible, zoom, fit);
  return {
    zoom,
    scroll: {
      x: clamp((view.scroll.x + pointer.x) * ratio - pointer.x, range.x.min, range.x.max),
      y: clamp((view.scroll.y + pointer.y) * ratio - pointer.y, range.y.min, range.y.max),
    },
  };
}

/**
 * Zoom after the container changes size (the side panel or the assistant opened or closed),
 * which refits the sheet. At the minimum the view was «Ajustar» and stays fitted. Zoomed in,
 * the sheet keeps its size on screen: the zoom follows the change of the fit, within the range.
 */
export function refitZoom(zoom: number, before: FitRect, after: FitRect): number {
  if (zoom <= ZOOM_MIN || !(before.width > 0) || !(after.width > 0)) return ZOOM_MIN;
  return clampZoom((zoom * before.width) / after.width);
}

/**
 * Scroll after that change: the plan point that was at the centre of the visible area goes
 * back to its centre, clamped to the new content (a drag's range with `pan`). At the minimum zoom, the origin.
 */
export function refitScroll(
  view: ViewState,
  before: { fit: FitRect; visible: Size },
  nextZoom: number,
  after: { fit: FitRect; container: Size; visible: Size },
  pan = false,
): ScreenPoint {
  if (nextZoom <= ZOOM_MIN || !(before.fit.width > 0 && before.fit.height > 0)) return { x: 0, y: 0 };
  // The centre as a fraction of the sheet, which does not change when the sheet is refitted.
  const u = ((view.scroll.x + before.visible.width / 2) / view.zoom - before.fit.offset.x) / before.fit.width;
  const v = ((view.scroll.y + before.visible.height / 2) / view.zoom - before.fit.offset.y) / before.fit.height;
  const range = scrollRange(after.container, after.visible, nextZoom, pan ? after.fit : undefined);
  return {
    x: clamp((u * after.fit.width + after.fit.offset.x) * nextZoom - after.visible.width / 2, range.x.min, range.x.max),
    y: clamp((v * after.fit.height + after.fit.offset.y) * nextZoom - after.visible.height / 2, range.y.min, range.y.max),
  };
}

/** The part of the visible area the content is framed in: clear of the rail and the edge tab. */
function freeArea(visible: Size) {
  return {
    x: FIT_LEFT,
    y: FIT_TOP,
    width: Math.max(visible.width - FIT_LEFT - FIT_RIGHT, 1),
    height: Math.max(visible.height - FIT_TOP - FIT_BOTTOM, 1),
  };
}

/**
 * Zoom that frames `rect` (normalized, on the sheet) in the free area of the visible area,
 * whichever side limits, within the range: 1 when the rectangle is (nearly) the whole sheet.
 */
export function rectZoom(rect: NormRect, fit: FitRect, visible: Size): number {
  if (!(rect.width > 0 && rect.height > 0 && fit.width > 0 && fit.height > 0)) return ZOOM_MIN;
  const free = freeArea(visible);
  return clampZoom(Math.min(free.width / (rect.width * fit.width), free.height / (rect.height * fit.height)));
}

/** Scroll that puts the centre of `rect` at the centre of the free area, clamped to the content. */
export function rectScroll(rect: NormRect, fit: FitRect, zoom: number, container: Size, visible: Size): ScreenPoint {
  if (zoom <= ZOOM_MIN) return { x: 0, y: 0 };
  const free = freeArea(visible);
  const centre = { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
  return {
    x: clamp((fit.offset.x + centre.x * fit.width) * zoom - (free.x + free.width / 2), 0, container.width * zoom - visible.width),
    y: clamp((fit.offset.y + centre.y * fit.height) * zoom - (free.y + free.height / 2), 0, container.height * zoom - visible.height),
  };
}

/** 1 → 100, 1.21 → 121. */
export function zoomPercent(zoom: number): number {
  return Math.round(zoom * 100);
}
