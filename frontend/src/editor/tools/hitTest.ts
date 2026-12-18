import type { Point } from '../../api/types';
import type { FitRect, ScreenPoint } from '../fit';
import { COUNT_RADIUS_PX, LINE_WIDTH_PX, type DrawableShape } from './geometry';

/*
 * Which shape is under a click, in screen pixels: normalized x and y are not the same
 * length on screen, so every point goes to fitted pixels times the zoom first.
 */

/** How far from a line or a mark a click still hits it, in screen pixels. */
export const HIT_TOLERANCE_PX = 6;
/** Segments used to approximate a bezier when hit-testing. */
const BEZIER_STEPS = 24;

const toScreen = (point: Point, fit: FitRect, zoom: number): ScreenPoint => ({
  x: point.x * fit.width * zoom,
  y: point.y * fit.height * zoom,
});

const distance = (a: ScreenPoint, b: ScreenPoint) => Math.hypot(a.x - b.x, a.y - b.y);

export function distanceToSegment(p: ScreenPoint, a: ScreenPoint, b: ScreenPoint): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lengthSq = dx * dx + dy * dy;
  if (lengthSq === 0) return distance(p, a);
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lengthSq));
  return distance(p, { x: a.x + t * dx, y: a.y + t * dy });
}

function distanceToPolyline(p: ScreenPoint, points: ScreenPoint[], closed = false): number {
  let best = Number.POSITIVE_INFINITY;
  const count = closed ? points.length : points.length - 1;
  for (let i = 0; i < count; i += 1) {
    best = Math.min(best, distanceToSegment(p, points[i], points[(i + 1) % points.length]));
  }
  return points.length === 1 ? distance(p, points[0]) : best;
}

/** Even-odd: inside the outline and outside every backout (a click in a hole misses). */
export function insideRings(p: ScreenPoint, rings: ScreenPoint[][]): boolean {
  let inside = false;
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
      const a = ring[i];
      const b = ring[j];
      if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
    }
  }
  return inside;
}

/** Points of a cubic bezier (control points relative to the start, as in the API). */
function bezierSamples(points: Point[], controls: Point[] | undefined): Point[] {
  const [start, end] = points;
  if (!start || !end || !controls || controls.length < 2) return points.slice(0, 2);
  const c1 = { x: start.x + controls[0].x, y: start.y + controls[0].y };
  const c2 = { x: start.x + controls[1].x, y: start.y + controls[1].y };
  const samples: Point[] = [];
  for (let i = 0; i <= BEZIER_STEPS; i += 1) {
    const t = i / BEZIER_STEPS;
    const u = 1 - t;
    const k = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
    samples.push({
      x: k[0] * start.x + k[1] * c1.x + k[2] * c2.x + k[3] * end.x,
      y: k[0] * start.y + k[1] * c1.y + k[2] * c2.y + k[3] * end.y,
    });
  }
  return samples;
}

function hits(item: DrawableShape, p: ScreenPoint, fit: FitRect, zoom: number, tolerance: number): boolean {
  const { shape } = item;
  const screen = (points: Point[]) => points.map((point) => toScreen(point, fit, zoom));
  switch (shape.type) {
    case 'countItem':
      return shape.points.length > 0 && distance(p, toScreen(shape.points[0], fit, zoom)) <= COUNT_RADIUS_PX + tolerance / 2;
    case 'line':
      return shape.points.length > 0 && distanceToPolyline(p, screen(shape.points)) <= LINE_WIDTH_PX / 2 + tolerance;
    case 'lineBezier':
      return (
        shape.points.length > 0 &&
        distanceToPolyline(p, screen(bezierSamples(shape.points, shape.meta.control_points))) <=
          LINE_WIDTH_PX / 2 + tolerance
      );
    case 'polygon': {
      const rings = [shape.points, ...(shape.meta.backouts ?? [])].filter((ring) => ring.length >= 3).map(screen);
      if (rings.length === 0) return false;
      if (insideRings(p, rings)) return true;
      return rings.some((ring) => distanceToPolyline(p, ring, true) <= LINE_WIDTH_PX / 2 + tolerance);
    }
    default:
      return false;
  }
}

/**
 * Id of the topmost shape under `point` (normalized), or `null`. `items` come in drawing
 * order, bottom first (`drawableShapes`), so the last hit wins.
 */
export function hitTest(
  point: Point,
  items: DrawableShape[],
  fit: FitRect,
  zoom: number,
  tolerance = HIT_TOLERANCE_PX,
): string | null {
  if (!Number.isFinite(point.x) || !Number.isFinite(point.y) || fit.width <= 0) return null;
  const p = toScreen(point, fit, zoom);
  for (let i = items.length - 1; i >= 0; i -= 1) {
    if (hits(items[i], p, fit, zoom, tolerance)) return items[i].shape.id;
  }
  return null;
}

/** Whether two plan points are within `px` screen pixels (a second click on the same spot). */
export function sameScreenSpot(a: Point, b: Point, fit: FitRect, zoom: number, px = 3): boolean {
  return distance(toScreen(a, fit, zoom), toScreen(b, fit, zoom)) <= px;
}
