/*
 * Pure geometry of the rooms (recintos). Every function works in one flat space where x and y
 * have the same unit (pixels of the sheet image, or screen pixels): the normalized 0..1 points
 * of the API are anisotropic on a sheet that is not square, so an angle or a rectangle computed
 * on them would be wrong. The caller converts first.
 */

export type XY = { x: number; y: number };

/** Absolute area of a ring (shoelace). */
export function ringArea(ring: readonly XY[]): number {
  let twice = 0;
  for (let i = 0; i < ring.length; i += 1) {
    const [p, q] = [ring[i], ring[(i + 1) % ring.length]];
    twice += p.x * q.y - q.x * p.y;
  }
  return Math.abs(twice) / 2;
}

/** Length of the outline of a closed ring. */
export function ringPerimeter(ring: readonly XY[]): number {
  let total = 0;
  for (let i = 0; i < ring.length; i += 1) {
    const [p, q] = [ring[i], ring[(i + 1) % ring.length]];
    total += Math.hypot(q.x - p.x, q.y - p.y);
  }
  return total;
}

/** Area of a polygon with holes: the outer ring less its backouts, never negative. */
export function polygonArea(rings: readonly (readonly XY[])[]): number {
  const [outer, ...holes] = rings;
  if (!outer) return 0;
  return Math.max(ringArea(outer) - holes.reduce((sum, hole) => sum + ringArea(hole), 0), 0);
}

/** Centroid of a ring (area weighted); the mean of its vertices when it has no area. */
export function ringCentroid(ring: readonly XY[]): XY {
  let twice = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < ring.length; i += 1) {
    const [p, q] = [ring[i], ring[(i + 1) % ring.length]];
    const cross = p.x * q.y - q.x * p.y;
    twice += cross;
    cx += (p.x + q.x) * cross;
    cy += (p.y + q.y) * cross;
  }
  if (twice === 0) {
    const n = ring.length || 1;
    return { x: ring.reduce((sum, p) => sum + p.x, 0) / n, y: ring.reduce((sum, p) => sum + p.y, 0) / n };
  }
  return { x: cx / (3 * twice), y: cy / (3 * twice) };
}

/** Convex hull (monotone chain), counter-clockwise on a y-up plane, without repeated points. */
export function convexHull(points: readonly XY[]): XY[] {
  const sorted = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  const unique = sorted.filter((p, i) => i === 0 || p.x !== sorted[i - 1].x || p.y !== sorted[i - 1].y);
  if (unique.length < 3) return unique;
  const cross = (o: XY, a: XY, b: XY) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const build = (list: XY[]) => {
    const half: XY[] = [];
    for (const p of list) {
      while (half.length >= 2 && cross(half[half.length - 2], half[half.length - 1], p) <= 0) half.pop();
      half.push(p);
    }
    half.pop();
    return half;
  };
  return [...build(unique), ...build([...unique].reverse())];
}

export type OrientedBox = {
  /** The shorter side, in the unit of the input. */
  short: number;
  /** The longer side. */
  long: number;
  /** Rotation of the long side from the x axis, in radians, in [0, PI). */
  angle: number;
};

/**
 * The enclosing rectangle of least area, free to turn: its sides are parallel to one of the edges
 * of the convex hull. Null for a ring with no area (fewer than 3 points, or all on a line).
 */
export function orientedBox(ring: readonly XY[]): OrientedBox | null {
  const hull = convexHull(ring);
  if (hull.length < 3) return null;
  let best: { area: number; short: number; long: number; angle: number } | null = null;
  for (let i = 0; i < hull.length; i += 1) {
    const [a, b] = [hull[i], hull[(i + 1) % hull.length]];
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    if (length === 0) continue;
    const [ux, uy] = [(b.x - a.x) / length, (b.y - a.y) / length];
    let [minU, maxU, minV, maxV] = [Infinity, -Infinity, Infinity, -Infinity];
    for (const p of hull) {
      const u = (p.x - a.x) * ux + (p.y - a.y) * uy;
      const v = -(p.x - a.x) * uy + (p.y - a.y) * ux;
      minU = Math.min(minU, u);
      maxU = Math.max(maxU, u);
      minV = Math.min(minV, v);
      maxV = Math.max(maxV, v);
    }
    const [du, dv] = [maxU - minU, maxV - minV];
    const area = du * dv;
    if (best === null || area < best.area - 1e-9) {
      const alongU = du >= dv;
      const raw = Math.atan2(alongU ? uy : ux, alongU ? ux : -uy);
      best = { area, short: Math.min(du, dv), long: Math.max(du, dv), angle: ((raw % Math.PI) + Math.PI) % Math.PI };
    }
  }
  return best && best.short > 0 ? { short: best.short, long: best.long, angle: best.angle } : null;
}

/** Whether a point is inside a ring (even-odd). */
export function pointInRing(point: XY, ring: readonly XY[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
    const [p, q] = [ring[i], ring[j]];
    if (p.y > point.y !== q.y > point.y && point.x < ((q.x - p.x) * (point.y - p.y)) / (q.y - p.y) + p.x) inside = !inside;
  }
  return inside;
}

/** Inside the outer ring and outside every backout: even-odd over all the rings, as it is drawn. */
export function insideRings(point: XY, rings: readonly (readonly XY[])[]): boolean {
  return rings.reduce((count, ring) => count + (pointInRing(point, ring) ? 1 : 0), 0) % 2 === 1;
}

/** The stretches of the horizontal line `y` that are inside the polygon, left to right. */
export function scanline(y: number, rings: readonly (readonly XY[])[]): [number, number][] {
  const crossings: number[] = [];
  for (const ring of rings) {
    for (let i = 0; i < ring.length; i += 1) {
      const [p, q] = [ring[i], ring[(i + 1) % ring.length]];
      // Half-open on y, so a vertex on the line counts once.
      if (p.y > y !== q.y > y) crossings.push(p.x + ((y - p.y) / (q.y - p.y)) * (q.x - p.x));
    }
  }
  crossings.sort((a, b) => a - b);
  const stretches: [number, number][] = [];
  for (let i = 0; i + 1 < crossings.length; i += 2) stretches.push([crossings[i], crossings[i + 1]]);
  return stretches;
}

const SCAN_STEPS = 12;

/**
 * A point inside the polygon, for its label: the centroid when it is inside (and not inside a
 * backout), otherwise the middle of the widest stretch of a few horizontal lines, so an L, a U or a
 * ring with a hole still gets a point on its body. Null for a ring with no area.
 */
export function interiorPoint(rings: readonly (readonly XY[])[]): XY | null {
  const [outer] = rings;
  if (!outer || outer.length < 3 || ringArea(outer) === 0) return null;
  const centroid = ringCentroid(outer);
  // The centroid of the outer ring may fall in a backout: with holes, look at the whole polygon.
  const withHoles = rings.length > 1 ? centroidOfPolygon(rings) : centroid;
  if (insideRings(withHoles, rings)) return withHoles;
  const ys = outer.map((p) => p.y);
  const [top, bottom] = [Math.min(...ys), Math.max(...ys)];
  let best: { width: number; x: number; y: number } | null = null;
  const lines = [withHoles.y, ...Array.from({ length: SCAN_STEPS }, (_, i) => top + ((i + 0.5) / SCAN_STEPS) * (bottom - top))];
  for (const y of lines) {
    for (const [from, to] of scanline(y, rings)) {
      if (best === null || to - from > best.width + 1e-9) best = { width: to - from, x: (from + to) / 2, y };
    }
  }
  return best ? { x: best.x, y: best.y } : null;
}

/** Centroid of a polygon with holes: the outer ring's, with each backout subtracted by its area. */
function centroidOfPolygon(rings: readonly (readonly XY[])[]): XY {
  const [outer, ...holes] = rings;
  const total = ringArea(outer);
  const base = ringCentroid(outer);
  let [mx, my, area] = [base.x * total, base.y * total, total];
  for (const hole of holes) {
    const [a, c] = [ringArea(hole), ringCentroid(hole)];
    mx -= c.x * a;
    my -= c.y * a;
    area -= a;
  }
  return area > 0 ? { x: mx / area, y: my / area } : base;
}

/**
 * Whether a rectangle centred at `center` lies inside the polygon: its corners and the middle of
 * its four sides (a notch or a hole in the middle of a side would otherwise slip through).
 */
export function rectInsideRings(center: XY, width: number, height: number, rings: readonly (readonly XY[])[]): boolean {
  const [hw, hh] = [width / 2, height / 2];
  const dx = [-hw, 0, hw];
  const dy = [-hh, 0, hh];
  for (const x of dx) {
    for (const y of dy) {
      if (!insideRings({ x: center.x + x, y: center.y + y }, rings)) return false;
    }
  }
  return true;
}

/** Whether two rectangles (centre and size) overlap, leaving `margin` between them. */
export function rectsOverlap(a: { x: number; y: number; width: number; height: number }, b: { x: number; y: number; width: number; height: number }, margin = 0): boolean {
  return Math.abs(a.x - b.x) < (a.width + b.width) / 2 + margin && Math.abs(a.y - b.y) < (a.height + b.height) / 2 + margin;
}
