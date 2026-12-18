import type { Point } from '../api/types';
import type { FitRect, ScreenPoint } from './fit';

/**
 * Conversions between the screen and the plan. A plan `Point` is normalized 0..1 over
 * the image, origin top-left, y down. Because the fit keeps the proportions, a point
 * normalized over the fitted rectangle is the same as over the original image.
 *
 * `stagePos` is where the origin of the unzoomed stage lands in the container, that is
 * `-scroll`, and `zoom` is the scale of the stage.
 */
export function screenToPlan(pos: ScreenPoint, stagePos: ScreenPoint, zoom: number, fit: FitRect): Point {
  return {
    x: ((pos.x - stagePos.x) / zoom - fit.offset.x) / fit.width,
    y: ((pos.y - stagePos.y) / zoom - fit.offset.y) / fit.height,
  };
}

export function planToScreen(point: Point, stagePos: ScreenPoint, zoom: number, fit: FitRect): ScreenPoint {
  return {
    x: (point.x * fit.width + fit.offset.x) * zoom + stagePos.x,
    y: (point.y * fit.height + fit.offset.y) * zoom + stagePos.y,
  };
}

/** Borders included. `false` for NaN or infinite values (a plan without size). */
export function isInsidePlan(point: Point): boolean {
  return point.x >= 0 && point.x <= 1 && point.y >= 0 && point.y <= 1;
}

/** Normalized point to pixels of the fitted plan: the units of the nodes drawn over the image. */
export function planToFitted(point: Point, fit: FitRect): ScreenPoint {
  return { x: point.x * fit.width, y: point.y * fit.height };
}

export function fittedToPlan(pos: ScreenPoint, fit: FitRect): Point {
  return { x: pos.x / fit.width, y: pos.y / fit.height };
}
