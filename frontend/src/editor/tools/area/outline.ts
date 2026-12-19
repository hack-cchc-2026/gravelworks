import type { Point, Shape } from '../../../api/types';
import type { FitRect } from '../../fit';
import { insideRings } from '../hitTest';

/*
 * Pure geometry of an outline being drawn (an area or a hole in one). Crossing and
 * containment work on normalized points: an affine change of units (x and y stretched
 * differently) keeps every crossing and every inside, so no screen conversion is needed.
 * Only "how close on screen" (closing on the first point) needs the fit and the zoom.
 */

/** A click this close to the first point (screen pixels, strictly less) closes the outline. */
export const CLOSE_DISTANCE_PX = 5;
/** Fewest points of an area or a hole. */
export const MIN_POINTS = 3;

const EPSILON = 1e-12;

function cross(o: Point, a: Point, b: Point): number {
  return (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
}

function onSegment(p: Point, a: Point, b: Point): boolean {
  return (
    Math.min(a.x, b.x) - EPSILON <= p.x &&
    p.x <= Math.max(a.x, b.x) + EPSILON &&
    Math.min(a.y, b.y) - EPSILON <= p.y &&
    p.y <= Math.max(a.y, b.y) + EPSILON
  );
}

const sign = (value: number) => (Math.abs(value) < EPSILON ? 0 : value > 0 ? 1 : -1);

/** Whether segments ab and cd touch or cross (touching ends and collinear overlap count). */
export function segmentsMeet(a: Point, b: Point, c: Point, d: Point): boolean {
  const d1 = sign(cross(c, d, a));
  const d2 = sign(cross(c, d, b));
  const d3 = sign(cross(a, b, c));
  const d4 = sign(cross(a, b, d));
  if (d1 !== d2 && d3 !== d4 && d1 !== 0 && d2 !== 0 && d3 !== 0 && d4 !== 0) return true;
  if (d1 === 0 && onSegment(a, c, d)) return true;
  if (d2 === 0 && onSegment(b, c, d)) return true;
  if (d3 === 0 && onSegment(c, a, b)) return true;
  if (d4 === 0 && onSegment(d, a, b)) return true;
  return false;
}

/**
 * Two edges that share the vertex `joint` (a then joint, joint then b): they fold onto each
 * other when b goes back along the first edge.
 */
function foldsBack(a: Point, joint: Point, b: Point): boolean {
  if (sign(cross(joint, a, b)) !== 0) return false;
  return (a.x - joint.x) * (b.x - joint.x) + (a.y - joint.y) * (b.y - joint.y) > 0;
}

/**
 * Whether the edge from the last point of the open outline to `next` crosses the outline
 * drawn so far (a new edge may only touch the edge before it at their shared point).
 */
export function newEdgeCrosses(points: Point[], next: Point): boolean {
  const n = points.length;
  if (n < 2) return false;
  const last = points[n - 1];
  if (foldsBack(points[n - 2], last, next)) return true;
  for (let i = 0; i < n - 2; i += 1) {
    if (segmentsMeet(points[i], points[i + 1], last, next)) return true;
  }
  return false;
}

/** Twice the signed area of a ring (shoelace). */
function doubleArea(ring: Point[]): number {
  let sum = 0;
  for (let i = 0; i < ring.length; i += 1) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    sum += a.x * b.y - b.x * a.y;
  }
  return sum;
}

/**
 * A closed ring is valid when it has 3 points or more, encloses some area and no two of its
 * edges meet except neighbours at their shared vertex (no crossing, no folding back).
 */
export function isSimpleRing(ring: Point[]): boolean {
  const n = ring.length;
  if (n < MIN_POINTS) return false;
  if (Math.abs(doubleArea(ring)) < EPSILON) return false;
  const edge = (i: number): [Point, Point] => [ring[i], ring[(i + 1) % n]];
  for (let i = 0; i < n; i += 1) {
    if (foldsBack(ring[(i + n - 1) % n], ring[i], ring[(i + 1) % n])) return false;
    for (let j = i + 1; j < n; j += 1) {
      const neighbours = j === i + 1 || (i === 0 && j === n - 1);
      if (neighbours) continue;
      const [a, b] = edge(i);
      const [c, d] = edge(j);
      if (segmentsMeet(a, b, c, d)) return false;
    }
  }
  return true;
}

/** The outline of an area and its holes, as rings of 3 points or more. */
export function shapeRings(shape: Shape): Point[][] {
  return [shape.points, ...(shape.meta.backouts ?? [])].filter((ring) => ring.length >= MIN_POINTS);
}

/** Why a hole does not fit its area: it leaves the outline, or it meets another hole. */
export type HoleProblem = 'outside' | 'overlap';

function onRing(point: Point, ring: Point[]): boolean {
  return ring.some((a, i) => {
    const b = ring[(i + 1) % ring.length];
    return sign(cross(a, b, point)) === 0 && onSegment(point, a, b);
  });
}

function edgeMeetsRing(a: Point, b: Point, ring: Point[]): boolean {
  return ring.some((c, i) => segmentsMeet(a, b, c, ring[(i + 1) % ring.length]));
}

/** A point of a hole: strictly inside the outline (not on it) and outside every other hole. */
export function holePointProblem(point: Point, rings: Point[][]): HoleProblem | null {
  const [outline, ...holes] = rings;
  if (!outline || !insideRings(point, [outline]) || onRing(point, outline)) return 'outside';
  if (holes.some((hole) => onRing(point, hole) || insideRings(point, [hole]))) return 'overlap';
  return null;
}

/** An edge of a hole: it must not touch the outline nor another hole. */
export function holeEdgeProblem(a: Point, b: Point, rings: Point[][]): HoleProblem | null {
  const [outline, ...holes] = rings;
  if (!outline || edgeMeetsRing(a, b, outline)) return 'outside';
  if (holes.some((hole) => edgeMeetsRing(a, b, hole))) return 'overlap';
  return null;
}

/**
 * A finished hole lies inside the area: every vertex and edge inside the outline and clear of
 * the other holes, and no other hole inside it (it would be subtracted twice).
 */
export function holeProblem(hole: Point[], rings: Point[][]): HoleProblem | null {
  for (const point of hole) {
    const problem = holePointProblem(point, rings);
    if (problem) return problem;
  }
  for (let i = 0; i < hole.length; i += 1) {
    const problem = holeEdgeProblem(hole[i], hole[(i + 1) % hole.length], rings);
    if (problem) return problem;
  }
  return rings.slice(1).some((other) => other.some((point) => insideRings(point, [hole]))) ? 'overlap' : null;
}

/** Inside the area and outside each of its holes (a point on an edge is not inside). */
export function insideArea(point: Point, rings: Point[][]): boolean {
  return rings.length > 0 && holePointProblem(point, rings) === null;
}

/** Distance between two plan points on screen, in pixels. */
export function screenDistance(a: Point, b: Point, fit: FitRect, zoom: number): number {
  return Math.hypot((a.x - b.x) * fit.width * zoom, (a.y - b.y) * fit.height * zoom);
}

/** A click that closes the outline: 3 points or more and less than 5 screen pixels from the first. */
export function closesOutline(points: Point[], click: Point, fit: FitRect, zoom: number): boolean {
  return points.length >= MIN_POINTS && screenDistance(points[0], click, fit, zoom) < CLOSE_DISTANCE_PX;
}
