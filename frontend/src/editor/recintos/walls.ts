import type { Condition, Page, Point, Shape } from '../../api/types';
import { metersPerPx } from '../tools/measureLabels';
import { interiorPoint, orientedBox, polygonArea, ringPerimeter, type XY } from './geometry';
import { roleMap } from './roles';

/*
 * The rooms of a sheet read from its walls: the closed regions that the lines of the wall and partition
 * partidas (and the windows drawn over them) make, the way a person would read the plan. Pure.
 *
 * How: the walls are drawn on a fine grid with their own thickness; the gaps a person closes without thinking
 * are closed first (an end that does not quite reach the wall it meets: 0,30 m; a door between two collinear
 * ends, or between an end and the wall in front of it: 1,2 m). Then the free cells are grouped. The group that
 * reaches the edge of the grid is the outside and is dropped, so are the regions under 1 m². What is left is
 * measured at the face of the walls (each wall takes half its thickness on each side, 0,15 m by default).
 *
 * The result does not depend on ids of shapes: a measurement that moves a wall by a few centimetres changes the
 * numbers, not the rooms. Each room has a key from its centroid so the names can follow it (see recintos.ts).
 */

/** An end this close to another wall is joined to it, in metres. */
export const JOIN_M = 0.3;
/** A door: the widest gap between collinear ends that does not open a room, in metres. */
export const GAP_MAX_M = 1.2;
/** Regions under this are not rooms, in m². */
export const MIN_AREA_M2 = 1;
/** Thickness of a wall whose partida carries none, in metres. */
export const DEFAULT_THICKNESS_M = 0.15;

const M_PER_INCH = 0.0254;
/** Size of a cell of the grid, in metres. */
const CELL_M = 0.025;
/** The grid never has more cells than this: a larger sheet gets larger cells. */
const MAX_CELLS = 3_000_000;
/** Free space kept around the walls so the outside always reaches the edge of the grid, in metres. */
const MARGIN_M = 1;
/** Thickness of what closes a gap: two cells, so it holds on a diagonal. */
const BRIDGE_THICKNESS_M = 2 * CELL_M;
const MIN_SEGMENT_M = 0.02;
const BEZIER_STEPS = 12;
/** How far from the axis of an end a collinear end may be, in metres, and how much the two directions may differ (cosine). */
const LATERAL_M = 0.2;
const ALIGNED_COS = Math.cos((15 * Math.PI) / 180);
/** A wall in front of a door is hit at least at this angle (sine). */
const CROSSING_SIN = 0.5;

export type Seg = { a: XY; b: XY; half: number };

export type DerivedRoom = {
  /** Stable name key from the rounded centroid, `c:<x>:<y>` in thousandths of the sheet. */
  key: string;
  /** The outline then its holes, in normalized coordinates of the sheet. */
  rings: Point[][];
  areaM2: number;
  perimeterM: number;
  /** Sides of the enclosing rectangle, free to turn, in metres. */
  box: { short: number; long: number } | null;
  /** A point inside, normalized. */
  anchor: Point;
};

const sub = (p: XY, q: XY): XY => ({ x: p.x - q.x, y: p.y - q.y });
const dot = (p: XY, q: XY): number => p.x * q.x + p.y * q.y;
const cross = (p: XY, q: XY): number => p.x * q.y - p.y * q.x;
const norm = (p: XY): number => Math.hypot(p.x, p.y);

function closestOn(seg: Seg, p: XY): XY {
  const d = sub(seg.b, seg.a);
  const len2 = dot(d, d);
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, dot(sub(p, seg.a), d) / len2));
  return { x: seg.a.x + d.x * t, y: seg.a.y + d.y * t };
}

/** A bezier of the API (control points relative to the start) as the points of a polyline. */
function curvePoints(shape: Shape): Point[] {
  const [start, end] = shape.points;
  const controls = shape.meta.control_points;
  if (!start || !end) return [];
  if (!controls || controls.length < 2) return [start, end];
  const c1 = { x: start.x + controls[0].x, y: start.y + controls[0].y };
  const c2 = { x: start.x + controls[1].x, y: start.y + controls[1].y };
  return Array.from({ length: BEZIER_STEPS + 1 }, (_, i) => {
    const t = i / BEZIER_STEPS;
    const u = 1 - t;
    const k = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
    return {
      x: k[0] * start.x + k[1] * c1.x + k[2] * c2.x + k[3] * end.x,
      y: k[0] * start.y + k[1] * c1.y + k[2] * c2.y + k[3] * end.y,
    };
  });
}

/** The wall segments of the sheet, in metres, each with half its thickness. */
function wallSegments(shapes: readonly Shape[], conditions: readonly Condition[], page: Page, mpp: number): Seg[] {
  const roles = roleMap(conditions);
  const byId = new Map(conditions.map((condition) => [condition.id, condition]));
  const [width, height] = [page.width_px as number, page.height_px as number];
  const toMeters = (p: Point): XY => ({ x: p.x * width * mpp, y: p.y * height * mpp });
  const segs: Seg[] = [];
  for (const shape of shapes) {
    if (shape.type !== 'line' && shape.type !== 'lineBezier') continue;
    const condition = byId.get(shape.condition_id);
    const role = roles.get(shape.condition_id);
    if (!condition || condition.kind !== 'linear' || (role !== 'muro' && role !== 'ventana')) continue;
    const points = shape.type === 'lineBezier' ? curvePoints(shape) : shape.points;
    if (points.some((p) => !Number.isFinite(p.x) || !Number.isFinite(p.y))) continue;
    const thickness = condition.width_in && condition.width_in > 0 ? condition.width_in * M_PER_INCH : DEFAULT_THICKNESS_M;
    const half = Math.max(thickness / 2, BRIDGE_THICKNESS_M / 2);
    for (let i = 1; i < points.length; i += 1) {
      const [a, b] = [toMeters(points[i - 1]), toMeters(points[i])];
      if (norm(sub(b, a)) >= MIN_SEGMENT_M) segs.push({ a, b, half });
    }
  }
  return segs;
}

/**
 * What a person closes without thinking, as thin segments: an end that falls short of the wall it meets
 * (within `JOIN_M`), and a door, that is the gap in front of an end (within `GAP_MAX_M`, straight on) up to
 * another end that faces it or up to the wall across.
 */
export function bridgesOf(segs: readonly Seg[]): Seg[] {
  const half = BRIDGE_THICKNESS_M / 2;
  const bridges: Seg[] = [];
  const bridge = (a: XY, b: XY) => bridges.push({ a, b, half });
  const ends = segs.flatMap((seg, index) => {
    const d = sub(seg.b, seg.a);
    const len = norm(d);
    const u = { x: d.x / len, y: d.y / len };
    return [
      { index, p: seg.a, out: { x: -u.x, y: -u.y } },
      { index, p: seg.b, out: u },
    ];
  });

  for (const end of ends) {
    // 1. An end that falls short of any wall, its end or its side.
    for (let j = 0; j < segs.length; j += 1) {
      if (j === end.index) continue;
      const q = closestOn(segs[j], end.p);
      const d = norm(sub(q, end.p));
      if (d > 0 && d <= JOIN_M) bridge(end.p, q);
    }

    // 2. A door: straight on, the nearest end that faces this one.
    let best: { dist: number; to: XY } | null = null;
    for (const other of ends) {
      if (other.index === end.index) continue;
      const v = sub(other.p, end.p);
      const dist = norm(v);
      if (dist <= JOIN_M || dist > GAP_MAX_M) continue;
      if (dot(v, end.out) / dist < ALIGNED_COS || Math.abs(cross(v, end.out)) > LATERAL_M) continue;
      if (dot(other.out, end.out) > -ALIGNED_COS) continue;
      if (best === null || dist < best.dist) best = { dist, to: other.p };
    }
    if (best) {
      bridge(end.p, best.to);
      continue;
    }

    // 3. A door next to a crossing wall: the first wall the end looks at, straight on.
    let hit: { t: number; at: XY } | null = null;
    for (let j = 0; j < segs.length; j += 1) {
      if (j === end.index) continue;
      const seg = segs[j];
      const e = sub(seg.b, seg.a);
      const len = norm(e);
      const denom = cross(end.out, e);
      if (Math.abs(denom) / len < CROSSING_SIN) continue;
      const w = sub(seg.a, end.p);
      const t = cross(w, e) / denom;
      const s = cross(w, end.out) / denom;
      if (t > JOIN_M && t <= GAP_MAX_M && s >= 0 && s <= 1 && (hit === null || t < hit.t)) {
        hit = { t, at: { x: end.p.x + end.out.x * t, y: end.p.y + end.out.y * t } };
      }
    }
    if (hit) bridge(end.p, hit.at);
  }
  return bridges;
}

type Grid = { ox: number; oy: number; w: number; h: number; cell: number; walls: Uint8Array };

function drawSegment(grid: Grid, seg: Seg): void {
  const { ox, oy, w, h, cell, walls } = grid;
  const r2 = seg.half * seg.half;
  const [minX, maxX] = [Math.min(seg.a.x, seg.b.x) - seg.half, Math.max(seg.a.x, seg.b.x) + seg.half];
  const [minY, maxY] = [Math.min(seg.a.y, seg.b.y) - seg.half, Math.max(seg.a.y, seg.b.y) + seg.half];
  const [i0, i1] = [Math.max(0, Math.floor((minX - ox) / cell)), Math.min(w - 1, Math.floor((maxX - ox) / cell))];
  const [j0, j1] = [Math.max(0, Math.floor((minY - oy) / cell)), Math.min(h - 1, Math.floor((maxY - oy) / cell))];
  const d = sub(seg.b, seg.a);
  const len2 = dot(d, d);
  for (let j = j0; j <= j1; j += 1) {
    const cy = oy + (j + 0.5) * cell;
    for (let i = i0; i <= i1; i += 1) {
      const cx = ox + (i + 0.5) * cell;
      const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((cx - seg.a.x) * d.x + (cy - seg.a.y) * d.y) / len2));
      const [dx, dy] = [cx - (seg.a.x + d.x * t), cy - (seg.a.y + d.y * t)];
      if (dx * dx + dy * dy <= r2) walls[j * w + i] = 1;
    }
  }
}

type Region = { label: number; from: number; to: number; touchesEdge: boolean };

/** Groups the free cells (4-connected). The cells of each region are `order[from..to)`. */
function labelRegions(grid: Grid): { labels: Int32Array; order: Int32Array; regions: Region[] } {
  const { w, h, walls } = grid;
  const labels = new Int32Array(w * h);
  const order = new Int32Array(w * h);
  const regions: Region[] = [];
  let tail = 0;
  for (let start = 0; start < w * h; start += 1) {
    if (walls[start] || labels[start]) continue;
    const label = regions.length + 1;
    const from = tail;
    let head = tail;
    let touchesEdge = false;
    labels[start] = label;
    order[tail++] = start;
    while (head < tail) {
      const at = order[head++];
      const [i, j] = [at % w, Math.floor(at / w)];
      if (i === 0 || j === 0 || i === w - 1 || j === h - 1) touchesEdge = true;
      const next = [i > 0 ? at - 1 : -1, i < w - 1 ? at + 1 : -1, j > 0 ? at - w : -1, j < h - 1 ? at + w : -1];
      for (const n of next) {
        if (n >= 0 && !walls[n] && !labels[n]) {
          labels[n] = label;
          order[tail++] = n;
        }
      }
    }
    regions.push({ label, from, to: tail, touchesEdge });
  }
  return { labels, order, regions };
}

/** The outlines of a region (the outer one and any holes) as corner points on the grid, in metres. */
function traceLoops(grid: Grid, labels: Int32Array, order: Int32Array, region: Region): XY[][] {
  const { ox, oy, w, h, cell } = grid;
  const stride = w + 1;
  const outgoing = new Map<number, number[]>();
  const edge = (x0: number, y0: number, x1: number, y1: number) => {
    const from = y0 * stride + x0;
    const list = outgoing.get(from);
    if (list) list.push(y1 * stride + x1);
    else outgoing.set(from, [y1 * stride + x1]);
  };
  const inside = (i: number, j: number) => i >= 0 && j >= 0 && i < w && j < h && labels[j * w + i] === region.label;
  for (let k = region.from; k < region.to; k += 1) {
    const [i, j] = [order[k] % w, Math.floor(order[k] / w)];
    // Clockwise around the region, with the region on the right.
    if (!inside(i, j - 1)) edge(i, j, i + 1, j);
    if (!inside(i + 1, j)) edge(i + 1, j, i + 1, j + 1);
    if (!inside(i, j + 1)) edge(i + 1, j + 1, i, j + 1);
    if (!inside(i - 1, j)) edge(i, j + 1, i, j);
  }

  const loops: XY[][] = [];
  for (const first of outgoing.keys()) {
    while (outgoing.get(first)?.length) {
      let current = first;
      const loop: XY[] = [];
      let previous = -1;
      for (;;) {
        const next = outgoing.get(current)?.pop();
        if (next === undefined) break;
        const [cx, cy] = [current % stride, Math.floor(current / stride)];
        const heading = ((next % stride) - cx) * 3 + (Math.floor(next / stride) - cy);
        // Only the corners: a straight run adds no point.
        if (heading !== previous) loop.push({ x: ox + cx * cell, y: oy + cy * cell });
        previous = heading;
        current = next;
        if (current === first) break;
      }
      if (loop.length >= 3) loops.push(loop);
    }
  }
  return loops;
}

const loopArea = (loop: readonly XY[]): number => {
  let twice = 0;
  for (let i = 0; i < loop.length; i += 1) {
    const [p, q] = [loop[i], loop[(i + 1) % loop.length]];
    twice += p.x * q.y - q.x * p.y;
  }
  return twice / 2;
};

/** Douglas-Peucker on an open chain, keeping both ends. */
function simplifyChain(chain: readonly XY[], epsilon: number): XY[] {
  if (chain.length <= 2) return [...chain];
  const [a, b] = [chain[0], chain[chain.length - 1]];
  const d = sub(b, a);
  const len = norm(d);
  let [far, dmax] = [0, -1];
  for (let i = 1; i < chain.length - 1; i += 1) {
    const dist = len === 0 ? norm(sub(chain[i], a)) : Math.abs(cross(d, sub(chain[i], a))) / len;
    if (dist > dmax) [far, dmax] = [i, dist];
  }
  if (dmax <= epsilon) return [a, b];
  return [...simplifyChain(chain.slice(0, far + 1), epsilon).slice(0, -1), ...simplifyChain(chain.slice(far), epsilon)];
}

/** A closed outline with its stair steps smoothed away (what the grid adds), splitting at the farthest corner. */
function simplifyRing(ring: readonly XY[], epsilon: number): XY[] {
  if (ring.length <= 4) return [...ring];
  let [far, dmax] = [0, -1];
  for (let i = 1; i < ring.length; i += 1) {
    const dist = norm(sub(ring[i], ring[0]));
    if (dist > dmax) [far, dmax] = [i, dist];
  }
  const first = simplifyChain(ring.slice(0, far + 1), epsilon);
  const second = simplifyChain([...ring.slice(far), ring[0]], epsilon);
  return [...first.slice(0, -1), ...second.slice(0, -1)];
}

/**
 * The rooms made by the wall, partition and window lines of the sheet. Empty without a scale (nothing can be
 * measured), and when the sheet has no walls. Regions under 1 m² and the outside are left out.
 */
export function roomsFromWalls(shapes: readonly Shape[], conditions: readonly Condition[], page: Page): DerivedRoom[] {
  const mpp = metersPerPx(page);
  if (mpp === null) return [];
  const segs = wallSegments(shapes, conditions, page, mpp);
  if (segs.length < 3) return [];
  const all = [...segs, ...bridgesOf(segs)];

  let [minX, minY, maxX, maxY] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const seg of all) {
    minX = Math.min(minX, seg.a.x, seg.b.x);
    maxX = Math.max(maxX, seg.a.x, seg.b.x);
    minY = Math.min(minY, seg.a.y, seg.b.y);
    maxY = Math.max(maxY, seg.a.y, seg.b.y);
  }
  const [spanX, spanY] = [maxX - minX + 2 * MARGIN_M, maxY - minY + 2 * MARGIN_M];
  const cell = Math.max(CELL_M, Math.sqrt((spanX * spanY) / MAX_CELLS));
  const grid: Grid = {
    ox: minX - MARGIN_M,
    oy: minY - MARGIN_M,
    w: Math.ceil(spanX / cell),
    h: Math.ceil(spanY / cell),
    cell,
    walls: new Uint8Array(0),
  };
  grid.walls = new Uint8Array(grid.w * grid.h);
  for (const seg of all) drawSegment(grid, seg);

  const { labels, order, regions } = labelRegions(grid);
  const [width, height] = [page.width_px as number, page.height_px as number];
  const toPlan = (p: XY): Point => ({ x: p.x / (width * mpp), y: p.y / (height * mpp) });
  const rooms: DerivedRoom[] = [];
  for (const region of regions) {
    if (region.touchesEdge) continue;
    // Area as the cells count it, to the face of the walls.
    if ((region.to - region.from) * cell * cell < MIN_AREA_M2) continue;
    const loops = traceLoops(grid, labels, order, region)
      .map((loop) => ({ loop: simplifyRing(loop, cell * 1.1), area: loopArea(loop) }))
      .filter((item) => item.loop.length >= 3)
      .sort((a, b) => Math.abs(b.area) - Math.abs(a.area));
    if (loops.length === 0) continue;
    // The largest outline is the room; the loops that turn the other way are holes (a column, a shaft).
    const outerSign = Math.sign(loops[0].area);
    const rings = [loops[0].loop, ...loops.slice(1).filter((item) => Math.sign(item.area) !== outerSign).map((item) => item.loop)];
    const areaM2 = polygonArea(rings);
    if (areaM2 < MIN_AREA_M2) continue;
    const inside = interiorPoint(rings);
    // Centroid of the free cells: stable under small moves of a wall.
    let [sx, sy] = [0, 0];
    for (let k = region.from; k < region.to; k += 1) {
      sx += order[k] % grid.w;
      sy += Math.floor(order[k] / grid.w);
    }
    const count = region.to - region.from;
    const centroid = toPlan({ x: grid.ox + (sx / count + 0.5) * cell, y: grid.oy + (sy / count + 0.5) * cell });
    const box = orientedBox(rings[0]);
    rooms.push({
      key: `c:${Math.round(centroid.x * 1000)}:${Math.round(centroid.y * 1000)}`,
      rings: rings.map((ring) => ring.map(toPlan)),
      areaM2,
      perimeterM: rings.reduce((sum, ring) => sum + ringPerimeter(ring), 0),
      box: box ? { short: box.short, long: box.long } : null,
      anchor: toPlan(inside ?? { x: grid.ox + (sx / count + 0.5) * cell, y: grid.oy + (sy / count + 0.5) * cell }),
    });
  }
  return rooms;
}
