/**
 * Pure geometry of the whole building: every level lifted with `liftSheet`, moved into the system of the building
 * and stacked at its elevation. Nothing is modeled again: the solids are the ones of each sheet, only moved.
 *
 * The first level defines the system. A level with two reference points is aligned with the similarity (translation,
 * rotation and uniform scale) that takes those points of its sheet to their place in the building; without them it
 * keeps the position of its sheet (identity).
 */
import type { Condition, Page, Point, Shape, TakeoffResponse } from '../../api/types';
import { closeLift, isMeasuredPiece } from '../closure';
import { computeBounds, liftSheet, SHEET_REASONS, type Lift, type Pending, type PendingReason, type Solid, type Vec2 } from '../geometry';
import { applySimilarity, IDENTITY, similarityFromPairs, similarityScale, type Similarity } from './similarity';
import type { Level, Zone } from './types';

/** The data of one sheet, as the takeoff of the API gives it. */
export type SheetData = Pick<TakeoffResponse, 'page' | 'shapes'>;

/**
 * The only place a level is lifted: the closed model of its sheet (corners, windows and doors), as the Hoja mode
 * draws it. Closing goes before the level is moved, because the pieces of a window carry heights from its floor.
 */
export function liftLevelSheet(page: Page, shapes: Shape[], conditions: Condition[]): Lift {
  return closeLift(liftSheet(page, shapes, conditions), conditions);
}

/** A solid of the building: the solid of its sheet, moved, with the level it belongs to. */
export type BuildingSolid = Solid & { levelId: string };

export type Alignment =
  /** Two reference points: moved, turned and scaled onto the building. */
  | 'points'
  /** Fewer than two points: the sheet keeps its own position. */
  | 'identity'
  /** Two points, but on top of each other (or with no target to go to): identity, and said. */
  | 'invalid_points';

export type LevelLift = {
  levelId: string;
  name: string;
  elevation: number;
  alignment: Alignment;
  transform: Similarity;
  /** Why nothing of the level could be put in meters (no scale, no size), or `null`. */
  problem: PendingReason | null;
  /** The sheet of the level is not loaded (or no longer exists). */
  missing: boolean;
  /** Measured pieces lifted (the pieces added to close the model are not counted). */
  solids: number;
  /** Highest point of its walls and pieces, in meters of the building, or `null` without any. */
  top: number | null;
};

export type BuildingNote =
  /** A level starts above the walls of the level under it: in the maqueta it floats. */
  | { kind: 'gap'; levelId: string; belowId: string; meters: number }
  /** No slab rests on the highest walls: the model is open at the top. */
  | { kind: 'no_roof'; topSlabLevelId: string | null };

export type BuildingLift = Omit<Lift, 'solids'> & {
  solids: BuildingSolid[];
  levels: LevelLift[];
  notes: BuildingNote[];
};

/** Below this, in meters, two levels are taken as touching. */
const CONTACT_TOLERANCE_M = 0.02;

const inZone = (zone: Zone, p: Point) => p.x >= zone.x0 && p.x <= zone.x1 && p.y >= zone.y0 && p.y <= zone.y1;

/** The shapes of the zone: a shape belongs to it when the middle of its points falls inside (a wall may cross the edge). */
export function shapesInZone(shapes: Shape[], zone: Zone | null): Shape[] {
  if (!zone) return shapes;
  return shapes.filter((shape) => {
    if (shape.points.length === 0) return false;
    const middle = {
      x: shape.points.reduce((sum, p) => sum + p.x, 0) / shape.points.length,
      y: shape.points.reduce((sum, p) => sum + p.y, 0) / shape.points.length,
    };
    return inZone(zone, middle);
  });
}

/**
 * The partidas each level lifts: its own list, or else every partida but the ones another level of the same sheet
 * takes as its own. `null` is every partida.
 */
function partidasOf(level: Level, levels: Level[]): { only: Set<string> | null; except: Set<string> } {
  if (level.conditionIds) return { only: new Set(level.conditionIds), except: new Set() };
  const except = new Set(levels.filter((other) => other.pageId === level.pageId && other.conditionIds).flatMap((other) => other.conditionIds ?? []));
  return { only: null, except };
}

/** The shapes of the zone that belong to the level, by its partidas. */
export function shapesOfLevel(shapes: Shape[], level: Level, levels: Level[]): Shape[] {
  const { only, except } = partidasOf(level, levels);
  return shapesInZone(shapes, level.zone).filter((shape) => (only ? only.has(shape.condition_id) : !except.has(shape.condition_id)));
}

/** A point of the image (0..1) in meters of its sheet. */
const toPlan = (sheet: { width: number; depth: number }, p: Point): Vec2 => ({ x: p.x * sheet.width, y: p.y * sheet.depth });

/**
 * Where each reference point of the first level sits in the building: the coordinates typed, or else its own
 * position on the plan. `null` for a point it does not have (or when its sheet cannot be put in meters).
 */
function firstLevelTargets(level: Level, sheet: { width: number; depth: number } | null): (Vec2 | null)[] {
  return [0, 1].map((index) => {
    const ref = level.refs[index];
    if (!ref) return null;
    if (ref.building) return ref.building;
    return sheet ? toPlan(sheet, ref.image) : null;
  });
}

function alignmentOf(level: Level, sheet: { width: number; depth: number } | null, firstTargets: (Vec2 | null)[]): { alignment: Alignment; transform: Similarity } {
  if (level.refs.length < 2 || !sheet) return { alignment: 'identity', transform: IDENTITY };
  const targets = [0, 1].map((index) => level.refs[index].building ?? firstTargets[index]);
  const [q1, q2] = targets;
  if (!q1 || !q2) return { alignment: 'invalid_points', transform: IDENTITY };
  const transform = similarityFromPairs(toPlan(sheet, level.refs[0].image), toPlan(sheet, level.refs[1].image), q1, q2);
  return transform ? { alignment: 'points', transform } : { alignment: 'invalid_points', transform: IDENTITY };
}

const placedEnds = (a: Vec2, b: Vec2) => ({ a, b, length: Math.hypot(b.x - a.x, b.y - a.y) });

/** Box around every solid, with walls taken as they are drawn (a closed wall reaches past its measured ends). */
function drawnBounds(solids: Solid[]): Lift['bounds'] {
  return computeBounds(solids.map((solid) => (solid.kind === 'wall' && solid.display ? { ...solid, a: solid.display.a, b: solid.display.b } : solid)));
}

/** The solid moved by `t` and raised by `elevation`. Heights and the dimensions of the partida stay as they are. */
export function placeSolid(solid: Solid, t: Similarity, elevation: number, levelId: string): BuildingSolid {
  const at = (p: Vec2) => applySimilarity(t, p);
  const common = { id: `${levelId}:${solid.id}`, levelId, base: solid.base + elevation };
  switch (solid.kind) {
    case 'wall': {
      const a = at(solid.a);
      const b = at(solid.b);
      // The drawn ends of a closed wall move with it; the measured ones stay in `a`, `b`.
      const display = solid.display && placedEnds(at(solid.display.a), at(solid.display.b));
      return { ...solid, ...common, a, b, length: Math.hypot(b.x - a.x, b.y - a.y), display };
    }
    case 'slab': {
      const outline = solid.outline.map(at);
      const holes = solid.holes.map((ring) => ring.map(at));
      const s = similarityScale(t);
      return { ...solid, ...common, outline, holes, area: solid.area * s * s };
    }
    case 'box':
      return { ...solid, ...common, center: at(solid.center) };
  }
}

const topOf = (solid: Solid) => (solid.kind === 'slab' ? solid.base + solid.thickness : solid.base + solid.height);

function mergePending(into: Map<string, Pending>, items: Pending[]) {
  for (const item of items) {
    const key = `${item.conditionId}|${item.reason}`;
    const found = into.get(key);
    if (found) found.shapes += item.shapes;
    else into.set(key, { ...item });
  }
}

/** Levels that float over the one below, and whether a slab closes the top. */
function notesOf(levels: LevelLift[], solids: BuildingSolid[]): BuildingNote[] {
  const notes: BuildingNote[] = [];
  const stacked = levels.filter((level) => level.top !== null).sort((a, b) => a.elevation - b.elevation);
  for (let i = 1; i < stacked.length; i += 1) {
    const below = stacked[i - 1];
    const level = stacked[i];
    const gap = level.elevation - (below.top as number);
    if (gap > CONTACT_TOLERANCE_M) notes.push({ kind: 'gap', levelId: level.levelId, belowId: below.levelId, meters: gap });
  }
  const standing = solids.filter((solid) => solid.kind !== 'slab' && !solid.flags.includes('flat') && !solid.flags.includes('marker'));
  if (standing.length > 0) {
    const wallTop = Math.max(...standing.map(topOf));
    const slabs = solids.filter((solid) => solid.kind === 'slab' && solid.thickness > 0);
    const roof = slabs.some((slab) => slab.base >= wallTop - CONTACT_TOLERANCE_M);
    if (!roof) {
      const highest = slabs.reduce<BuildingSolid | null>((best, slab) => (best === null || topOf(slab) > topOf(best) ? slab : best), null);
      notes.push({ kind: 'no_roof', topSlabLevelId: highest?.levelId ?? null });
    }
  }
  return notes;
}

/**
 * Lifts every level and joins them. `sheets` has the takeoff of each sheet by page id; a level whose sheet is not
 * there is listed as missing. Only the shapes inside the zone of a level, of its partidas, are lifted. The result
 * has no `sheet`: there is no single sheet under a building.
 */
export function liftBuilding(levels: Level[], sheets: Record<string, SheetData | undefined>, conditions: Condition[]): BuildingLift {
  const solids: BuildingSolid[] = [];
  const pending = new Map<string, Pending>();
  const results: LevelLift[] = [];

  const lifts = levels.map((level) => {
    const data = sheets[level.pageId];
    return data ? liftLevelSheet(data.page, shapesOfLevel(data.shapes, level, levels), conditions) : null;
  });
  const first = levels[0];
  const firstTargets = first ? firstLevelTargets(first, lifts[0]?.sheet ?? null) : [null, null];

  levels.forEach((level, index) => {
    const lift = lifts[index];
    const { alignment, transform } = alignmentOf(level, lift?.sheet ?? null, firstTargets);
    const placed = (lift?.solids ?? []).map((solid) => placeSolid(solid, transform, level.elevation, level.id));
    solids.push(...placed);
    if (lift) mergePending(pending, lift.pending);
    const problem = lift?.pending.find((item) => SHEET_REASONS.includes(item.reason))?.reason ?? null;
    const standing = placed.filter((solid) => solid.kind !== 'slab' && !solid.flags.includes('flat') && !solid.flags.includes('marker'));
    results.push({
      levelId: level.id,
      name: level.name,
      elevation: level.elevation,
      alignment,
      transform,
      problem,
      missing: !lift,
      solids: placed.filter(isMeasuredPiece).length,
      top: standing.length > 0 ? Math.max(...standing.map(topOf)) : placed.length > 0 ? level.elevation : null,
    });
  });

  return {
    solids,
    pending: [...pending.values()],
    sheet: null,
    bounds: drawnBounds(solids),
    levels: results,
    notes: notesOf(results, solids),
  };
}

/**
 * How many times the backend total of each sheet counts in the building. A sheet repeated in several levels without
 * zones (a typical floor) counts once per level; a sheet split in zones counts once, because the backend measures
 * the whole sheet and the app never splits a quantity.
 */
export function sheetWeights(levels: Level[]): Map<string, number> {
  const weights = new Map<string, number>();
  const zoned = new Set(levels.filter((level) => level.zone !== null).map((level) => level.pageId));
  for (const level of levels) {
    if (zoned.has(level.pageId)) weights.set(level.pageId, 1);
    else weights.set(level.pageId, (weights.get(level.pageId) ?? 0) + 1);
  }
  return weights;
}
