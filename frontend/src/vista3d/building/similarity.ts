/**
 * Similarity transforms of the plane (translation, rotation and uniform scale, no mirror), as the complex map
 * `z -> a z + b`. Two pairs of points fix one exactly.
 */
import type { Vec2 } from '../geometry';

/** `x' = ax x - ay y + bx`, `y' = ay x + ax y + by`. */
export type Similarity = { ax: number; ay: number; bx: number; by: number };

export const IDENTITY: Similarity = { ax: 1, ay: 0, bx: 0, by: 0 };

/** Two points closer than this, in meters, cannot fix a rotation or a scale. */
const MIN_SPAN_M = 0.01;

export function applySimilarity(t: Similarity, p: Vec2): Vec2 {
  return { x: t.ax * p.x - t.ay * p.y + t.bx, y: t.ay * p.x + t.ax * p.y + t.by };
}

/** How much the transform stretches lengths. */
export const similarityScale = (t: Similarity) => Math.hypot(t.ax, t.ay);

/** Rotation of the transform, in radians, counterclockwise in plan coordinates. */
export const similarityAngle = (t: Similarity) => Math.atan2(t.ay, t.ax);

/**
 * The similarity that takes `p1` to `q1` and `p2` to `q2`, or `null` when either pair is too close to say a
 * direction (the same point clicked twice).
 */
export function similarityFromPairs(p1: Vec2, p2: Vec2, q1: Vec2, q2: Vec2): Similarity | null {
  const dpx = p2.x - p1.x;
  const dpy = p2.y - p1.y;
  const dqx = q2.x - q1.x;
  const dqy = q2.y - q1.y;
  const span = dpx * dpx + dpy * dpy;
  if (Math.sqrt(span) < MIN_SPAN_M || Math.hypot(dqx, dqy) < MIN_SPAN_M) return null;
  // a = dq / dp, as complex numbers.
  const ax = (dqx * dpx + dqy * dpy) / span;
  const ay = (dqy * dpx - dqx * dpy) / span;
  return { ax, ay, bx: q1.x - (ax * p1.x - ay * p1.y), by: q1.y - (ay * p1.x + ax * p1.y) };
}
