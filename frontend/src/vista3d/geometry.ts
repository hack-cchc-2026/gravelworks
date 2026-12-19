/**
 * Pure geometry of the 3D view (FE-17), reused by the IFC export (FE-20). It imports nothing from three or React.
 *
 * It turns what was measured on one sheet (shapes in 0..1 coordinates) into solids in meters, using the same
 * conversion as the simulated backend (`api/mockQuantities.ts`): paper inches per real foot (`scale.value`), dpi and
 * the size of the image in px. Plan coordinates keep the sheet orientation: `x` to the right, `y` down the sheet.
 * Every solid stands on `base` (0) and rises `height` meters. Nothing is invented: a missing dimension never
 * becomes a number, it is either flagged (a default marker) or left out and listed in `pending`.
 */
import type { Condition, ConditionKind, Page, Point, Shape } from '../api/types';

/** Meters per inch. */
const M_PER_IN = 0.0254;
/** Meters per real foot, for the paper-inches-per-foot scale. */
const M_PER_FT = 0.3048;

/** Wall thickness drawn when the partida has none: visible, and flagged so nobody reads it as a measure. */
export const DEFAULT_THICKNESS_M = 0.15;
/** Side of the marker drawn for a count item without full dimensions. */
export const MARKER_SIZE_M = 0.4;
/** A curved line is cut in this many straight segments, one wall each. */
const BEZIER_SEGMENTS = 32;

export type Vec2 = { x: number; y: number };

export type SolidFlag =
  /** The wall has no thickness in its partida: `DEFAULT_THICKNESS_M` was used. */
  | 'default_thickness'
  /** The count item has no full dimensions: a small marker, not a measured piece. */
  | 'marker'
  /** The height or thickness is missing: only the footprint is drawn, flat. */
  | 'flat'
  /** The partida has slope: the solid is drawn level and its measures are those of the plan. */
  | 'slope_ignored';

/**
 * What a piece of the closed model is (see `closure.ts`). A solid with a role is drawn, not measured: its size is the
 * drawn one. `sill` and `door` stand for the measured piece they replace; `glass`, `lintel` and `split` are extra
 * pieces of the same partida that exist only to close the model.
 */
export type SolidRole = 'sill' | 'glass' | 'lintel' | 'door' | 'split';

type SolidBase = {
  /** Stable id: the shape id, with the segment number for walls. */
  id: string;
  shapeId: string;
  conditionId: string;
  /** Elevation of the bottom, in meters. */
  base: number;
  flags: SolidFlag[];
  /** Set by `closeLift` on the pieces it draws; absent on what was measured. */
  role?: SolidRole;
  /** Partida of the wall that holds this piece (a sill, a lintel): its color is the wall's. */
  hostId?: string;
};

/** One straight segment of a linear partida. `height` 0 means flat (footprint only). */
export type WallSolid = SolidBase & {
  kind: 'wall';
  a: Vec2;
  b: Vec2;
  length: number;
  height: number;
  thickness: number;
  /**
   * How the wall is drawn when it differs from how it was measured (a corner closed, a window cut out of it). `a`,
   * `b` and `length` stay the measured ones, so the quantities never move.
   */
  display?: { a: Vec2; b: Vec2; length: number };
};

/** An area partida extruded by its thickness, minus the holes (`meta.backouts`). `thickness` 0 means flat. */
export type SlabSolid = SolidBase & {
  kind: 'slab';
  outline: Vec2[];
  holes: Vec2[][];
  thickness: number;
  /** Outline area minus the holes, in m². */
  area: number;
};

/** A count item: a box centered on its point. */
export type BoxSolid = SolidBase & {
  kind: 'box';
  center: Vec2;
  width: number;
  depth: number;
  height: number;
};

export type Solid = WallSolid | SlabSolid | BoxSolid;

export type PendingReason =
  | 'missing_size'
  | 'missing_scale'
  | 'invalid_scale'
  | 'invalid_dpi'
  | 'missing_height'
  | 'missing_thickness'
  | 'invalid_geometry';

/** Reasons that stop the whole sheet: without them nothing has a position in meters. */
export const SHEET_REASONS: readonly PendingReason[] = ['missing_size', 'missing_scale', 'invalid_scale', 'invalid_dpi'];

/** A partida that could not be lifted (or only drawn flat) on this sheet, and why. */
export type Pending = {
  conditionId: string;
  name: string;
  kind: ConditionKind;
  reason: PendingReason;
  /** How many shapes of the partida this affects. */
  shapes: number;
};

export type Bounds = { minX: number; maxX: number; minY: number; maxY: number; height: number };

export type Lift = {
  solids: Solid[];
  pending: Pending[];
  /** Real size of the sheet in meters, or `null` when it cannot be converted. */
  sheet: { width: number; depth: number } | null;
  /** Box around every solid, or `null` when there is none. */
  bounds: Bounds | null;
};

const positive = (value: number | null): number | null => (value !== null && Number.isFinite(value) && value > 0 ? value : null);

/** Why the sheet cannot be converted to meters, or `null` when it can. Same order of checks as the backend. */
export function sheetProblem(page: Page): PendingReason | null {
  const { width_px: width, height_px: height, dpi, scale } = page;
  if (width === null || height === null || !(width > 0) || !(height > 0)) return 'missing_size';
  if (scale === null || scale === undefined) return 'missing_scale';
  if (!(scale.value > 0) || !Number.isFinite(scale.value)) return 'invalid_scale';
  if (dpi === null || !(dpi > 0)) return 'invalid_dpi';
  return null;
}

const isInRange = (p: Point) => Number.isFinite(p.x) && Number.isFinite(p.y) && p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1;

function isValidShape(shape: Shape): boolean {
  if (!shape.points.every(isInRange)) return false;
  if (shape.type === 'polygon') return shape.points.length >= 3;
  if (shape.type === 'countItem') return shape.points.length >= 1;
  return shape.points.length >= 2;
}

const SHAPE_KIND: Record<Shape['type'], ConditionKind> = {
  line: 'linear',
  lineBezier: 'linear',
  polygon: 'area',
  countItem: 'count',
};

/** Area of a ring in the units of its points (shoelace), always positive. */
export function ringArea(ring: Vec2[]): number {
  let sum = 0;
  for (let i = 0; i < ring.length; i += 1) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    sum += a.x * b.y - b.x * a.y;
  }
  return Math.abs(sum) / 2;
}

/** Volume in m³ of any solid. A flat solid has none. */
export function solidVolume(solid: Solid): number {
  switch (solid.kind) {
    case 'wall':
      return solid.length * solid.height * solid.thickness;
    case 'slab':
      return solid.area * solid.thickness;
    case 'box':
      return solid.width * solid.depth * solid.height;
  }
}

/** The points of a curved line, cut in straight pieces. Control points are relative to the first point (see the API). */
function bezierPoints(shape: Shape): Point[] {
  const [p0, p1] = shape.points;
  const [c1, c2] = shape.meta.control_points ?? [];
  if (!c1 || !c2) return shape.points;
  const xs = [p0.x, p0.x + c1.x, p0.x + c2.x, p1.x];
  const ys = [p0.y, p0.y + c1.y, p0.y + c2.y, p1.y];
  const at = (v: number[], t: number) =>
    (1 - t) ** 3 * v[0] + 3 * (1 - t) ** 2 * t * v[1] + 3 * (1 - t) * t ** 2 * v[2] + t ** 3 * v[3];
  const points: Point[] = [];
  for (let i = 0; i <= BEZIER_SEGMENTS; i += 1) {
    const t = i / BEZIER_SEGMENTS;
    points.push({ x: at(xs, t), y: at(ys, t) });
  }
  return points;
}

export function computeBounds(solids: Solid[]): Bounds | null {
  if (solids.length === 0) return null;
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let height = 0;
  const take = (x: number, y: number, pad = 0) => {
    minX = Math.min(minX, x - pad);
    maxX = Math.max(maxX, x + pad);
    minY = Math.min(minY, y - pad);
    maxY = Math.max(maxY, y + pad);
  };
  for (const solid of solids) {
    if (solid.kind === 'wall') {
      take(solid.a.x, solid.a.y, solid.thickness / 2);
      take(solid.b.x, solid.b.y, solid.thickness / 2);
      height = Math.max(height, solid.base + solid.height);
    } else if (solid.kind === 'slab') {
      for (const p of solid.outline) take(p.x, p.y);
      height = Math.max(height, solid.base + solid.thickness);
    } else {
      take(solid.center.x, solid.center.y, Math.max(solid.width, solid.depth) / 2);
      height = Math.max(height, solid.base + solid.height);
    }
  }
  return { minX, maxX, minY, maxY, height };
}

/**
 * Lifts the shapes of one sheet into solids.
 *
 * - `line` / `lineBezier` of a linear partida: one wall per segment, `length` from the segment, `height_in` high and
 *   `width_in` thick. Without thickness: `DEFAULT_THICKNESS_M`, flagged. Without height: flat footprint, listed.
 * - `polygon` of an area partida: a slab of thickness `height_in` (how the simulated backend gets the volume), with
 *   the holes of `meta.backouts`. Without thickness: flat footprint, listed.
 * - `countItem` of a count partida: a box `width_in` x `depth_in` (or `width_in`) x `height_in`; if any is missing,
 *   a small flagged marker.
 * - A sheet without a usable scale or size lifts nothing: every partida with shapes goes to `pending`.
 */
export function liftSheet(page: Page, shapes: Shape[], conditions: Condition[]): Lift {
  const byId = new Map(conditions.map((condition) => [condition.id, condition]));
  const pending = new Map<string, Pending>();
  const addPending = (condition: Condition, reason: PendingReason) => {
    const key = `${condition.id}|${reason}`;
    const found = pending.get(key);
    if (found) found.shapes += 1;
    else pending.set(key, { conditionId: condition.id, name: condition.name, kind: condition.kind, reason, shapes: 1 });
  };

  const problem = sheetProblem(page);
  if (problem !== null) {
    for (const shape of shapes) {
      const condition = byId.get(shape.condition_id);
      if (condition) addPending(condition, problem);
    }
    return { solids: [], pending: [...pending.values()], sheet: null, bounds: null };
  }

  const widthPx = page.width_px as number;
  const heightPx = page.height_px as number;
  const metersPerPx = M_PER_FT / ((page.dpi as number) * (page.scale?.value as number));
  const toPlan = (p: Point): Vec2 => ({ x: p.x * widthPx * metersPerPx, y: p.y * heightPx * metersPerPx });

  const solids: Solid[] = [];
  for (const shape of shapes) {
    const condition = byId.get(shape.condition_id);
    if (!condition) continue;
    if (SHAPE_KIND[shape.type] !== condition.kind || !isValidShape(shape)) {
      addPending(condition, 'invalid_geometry');
      continue;
    }

    const flags: SolidFlag[] = condition.slope_pct !== 0 ? ['slope_ignored'] : [];
    const base = { shapeId: shape.id, conditionId: condition.id, base: 0 };
    const height = positive(condition.height_in);
    const width = positive(condition.width_in);
    const depth = positive(condition.depth_in);

    if (condition.kind === 'linear') {
      const points = (shape.type === 'lineBezier' ? bezierPoints(shape) : shape.points).map(toPlan);
      const thickness = width === null ? DEFAULT_THICKNESS_M : width * M_PER_IN;
      const wallFlags: SolidFlag[] = [...flags];
      if (width === null) wallFlags.push('default_thickness');
      if (height === null) {
        wallFlags.push('flat');
        addPending(condition, 'missing_height');
      }
      for (let i = 0; i < points.length - 1; i += 1) {
        const a = points[i];
        const b = points[i + 1];
        const length = Math.hypot(b.x - a.x, b.y - a.y);
        if (length === 0) continue;
        solids.push({
          ...base,
          id: `${shape.id}:${i}`,
          kind: 'wall',
          a,
          b,
          length,
          height: height === null ? 0 : height * M_PER_IN,
          thickness,
          flags: wallFlags,
        });
      }
    } else if (condition.kind === 'area') {
      const outline = shape.points.map(toPlan);
      const holes = (shape.meta.backouts ?? []).filter((ring) => ring.length >= 3 && ring.every(isInRange)).map((ring) => ring.map(toPlan));
      const area = ringArea(outline) - holes.reduce((sum, ring) => sum + ringArea(ring), 0);
      const slabFlags: SolidFlag[] = [...flags];
      if (height === null) {
        slabFlags.push('flat');
        addPending(condition, 'missing_thickness');
      }
      solids.push({ ...base, id: shape.id, kind: 'slab', outline, holes, thickness: height === null ? 0 : height * M_PER_IN, area, flags: slabFlags });
    } else {
      const center = toPlan(shape.points[0]);
      const sideY = depth ?? width;
      const complete = width !== null && sideY !== null && height !== null;
      solids.push({
        ...base,
        id: shape.id,
        kind: 'box',
        center,
        width: complete ? width * M_PER_IN : MARKER_SIZE_M,
        depth: complete ? sideY * M_PER_IN : MARKER_SIZE_M,
        height: complete ? height * M_PER_IN : MARKER_SIZE_M,
        flags: complete ? flags : [...flags, 'marker'],
      });
    }
  }

  return {
    solids,
    pending: [...pending.values()],
    sheet: { width: widthPx * metersPerPx, depth: heightPx * metersPerPx },
    bounds: computeBounds(solids),
  };
}
