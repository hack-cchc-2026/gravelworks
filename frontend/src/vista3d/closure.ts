/**
 * Closed model of the 3D view. Pure: no three, no React.
 *
 * `liftSheet` raises every shape on its own, without knowing what it is: a window drawn over the line of its wall
 * becomes a low wall with a hole above, a door (a point inside the room) becomes a floating box, and every wall stops
 * exactly at its measured end, so corners and T joints are left open by half a thickness. `closeLift` reads the
 * partida names, takes the result of `liftSheet` and returns a model that reads as a building:
 *
 * - a window is a sill, a thin translucent glass and a lintel up to the height of the neighbor wall;
 * - a door is a leaf plus a lintel, set in the opening nearest to its point;
 * - an opening with nothing in it gets a lintel;
 * - corners and joints are closed by lengthening the wall ends.
 *
 * It never touches what was measured: `length`, `a`, `b` and `area` stay, the drawn shape goes in `display` or in a
 * piece with a `role`. The panel, the quantities and the IFC keep working with the measured values.
 */
import type { Condition } from '../api/types';
import { computeBounds, type Lift, type Solid, type SolidRole, type Vec2, type WallSolid } from './geometry';

export type PartidaRole = 'muro' | 'ventana' | 'puerta' | 'losa' | 'techo';

/** Word beginnings (without accents or capitals) that tell what a partida is. The first match wins, in this order. */
const ROLE_WORDS: ReadonlyArray<readonly [PartidaRole, readonly string[]]> = [
  ['ventana', ['ventan']],
  ['puerta', ['puerta', 'porton']],
  ['muro', ['muro', 'tabique', 'medianer']],
  ['losa', ['losa', 'radier', 'piso']],
  ['techo', ['cubierta', 'techumbre']],
];

const normalize = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

/** What a partida is, from its name, or `null` when it does not match (it is left as it was lifted). */
export function partidaRole(name: string): PartidaRole | null {
  const words = normalize(name).split(/[^a-z0-9]+/).filter(Boolean);
  for (const [role, stems] of ROLE_WORDS) {
    if (words.some((word) => stems.some((stem) => word.startsWith(stem)))) return role;
  }
  return null;
}

/** Sill: from the floor to here. Glass: from here to `HEAD_M`. Lintel: from `HEAD_M` up to the wall. */
export const SILL_M = 0.9;
export const HEAD_M = 2.1;
export const GLASS_THICKNESS_M = 0.02;
/** Thickness and height of the wall that holds a window when there is none near. */
const FALLBACK_THICKNESS_M = 0.15;
const FALLBACK_HEIGHT_M = 2.4;
/** A wall counts as the neighbor of a window when it is this close (m). */
const HOST_REACH_M = 0.3;

export const DOOR_THICKNESS_M = 0.04;
export const DOOR_HEIGHT_M = 2.0;
export const DOOR_WIDTH_M = 0.9;
/** A door point looks for an opening this far (m). */
const DOOR_REACH_M = 1.5;
/** A door set in a wall with no opening is drawn this much thicker than the wall, so it is seen on both faces. */
const DOOR_PROUD_M = 0.03;

/** Openings between two wall ends: from this width to this one. */
const GAP_MIN_M = 0.6;
const GAP_MAX_M = 2.0;
/** An opening this narrow (or less) with no window or door gets a lintel from `DOOR_HEIGHT_M`. */
const LINTEL_GAP_MAX_M = 1.2;

/** Two openings whose ends are this close (m) are the same opening. */
const SAME_SPAN_M = 0.05;
/** A door point this far (m) past the end of a wall is in the line of the wall, not over it. */
const DOOR_ON_WALL_M = 0.05;

/** A wall end this close to another wall (end or axis) is closed against it. */
const JOINT_REACH_M = 0.3;
/** A wall is never lengthened more than this (m). */
const JOINT_MAX_M = 0.3;
/** Two collinear ends this close are one wall cut by a drawing artifact: each goes half way. */
const SEAM_MAX_M = 0.35;

/** Sine of the angle under which two walls are parallel, and over which they are not. */
const PARALLEL_SIN = 0.1;
const CROSSING_SIN = 0.3;
/** How far apart two collinear axes can be (m). */
const AXIS_TOLERANCE_M = 0.25;
/** A window cuts a wall only when they overlap more than this (m). */
const CUT_MIN_M = 0.1;
/** Wall pieces shorter than this are dropped (m). */
const PIECE_MIN_M = 0.05;
const EPS = 1e-6;

const sub = (p: Vec2, q: Vec2): Vec2 => ({ x: p.x - q.x, y: p.y - q.y });
const add = (p: Vec2, q: Vec2): Vec2 => ({ x: p.x + q.x, y: p.y + q.y });
const scale = (p: Vec2, k: number): Vec2 => ({ x: p.x * k, y: p.y * k });
const dot = (p: Vec2, q: Vec2) => p.x * q.x + p.y * q.y;
const cross = (p: Vec2, q: Vec2) => p.x * q.y - p.y * q.x;
const norm = (p: Vec2) => Math.hypot(p.x, p.y);

/** A straight piece of a linear partida, with what is needed to join it to the others. */
type Seg = {
  solid: WallSolid;
  a: Vec2;
  b: Vec2;
  dir: Vec2;
  length: number;
  thickness: number;
  height: number;
};

function segOf(solid: WallSolid): Seg {
  const length = norm(sub(solid.b, solid.a));
  return { solid, a: solid.a, b: solid.b, dir: scale(sub(solid.b, solid.a), 1 / length), length, thickness: solid.thickness, height: solid.height };
}

/** Where a point lands on the line of a segment (`u` along it, `v` across it) and how far it is from the segment itself. */
function locate(seg: { a: Vec2; dir: Vec2; length: number }, point: Vec2) {
  const rel = sub(point, seg.a);
  const u = dot(rel, seg.dir);
  const v = cross(seg.dir, rel);
  const along = Math.max(0, -u, u - seg.length);
  return { u, v, distance: Math.hypot(along, v) };
}

type Piece = { from: number; to: number };

function wallPiece(source: WallSolid, id: string, a: Vec2, b: Vec2, overrides: Partial<WallSolid>): WallSolid {
  return { ...source, id, a, b, length: norm(sub(b, a)), display: undefined, ...overrides };
}

/** An opening between the end of a wall and whatever stands in front of it. */
type Gap = {
  key: string;
  /** Stable id for the pieces drawn in it. */
  id: string;
  /** Where the opening starts (the wall end) and where it stops (the next wall end, or the face of a crossing wall). */
  from: Vec2;
  to: Vec2;
  width: number;
  thickness: number;
  height: number;
  host: WallSolid;
  /** The two walls end to end: only these take a lintel on their own. Against a crossing wall, only a door asks for it. */
  collinear: boolean;
};

/** A window on the line of the opening that covers at least half of it. */
function coversGap(window: Seg, from: Vec2, to: Vec2): boolean {
  const width = norm(sub(to, from));
  const dir = scale(sub(to, from), 1 / width);
  if (Math.abs(cross(dir, window.dir)) > PARALLEL_SIN) return false;
  const rel = (p: Vec2) => sub(p, from);
  if (Math.abs(cross(dir, rel(scale(add(window.a, window.b), 0.5)))) > HOST_REACH_M) return false;
  const ends = [dot(rel(window.a), dir), dot(rel(window.b), dir)];
  const overlap = Math.min(Math.max(...ends), width) - Math.max(Math.min(...ends), 0);
  return overlap >= width / 2;
}

/** Two openings that start and stop within `SAME_SPAN_M` of each other, whichever way they were measured. */
function sameSpan(first: Gap, second: Gap): boolean {
  const near = (p: Vec2, q: Vec2) => norm(sub(p, q)) <= SAME_SPAN_M;
  return (near(first.from, second.from) && near(first.to, second.to)) || (near(first.from, second.to) && near(first.to, second.from));
}

function findGaps(walls: Seg[], windows: Seg[]): Gap[] {
  const gaps = new Map<string, Gap>();
  const blockers = [...walls, ...windows];
  for (const wall of walls) {
    for (const end of [0, 1] as const) {
      const point = end === 0 ? wall.a : wall.b;
      const out = scale(wall.dir, end === 0 ? -1 : 1);
      let best: { s: number; other: Seg; key: string; collinear: boolean } | null = null;
      for (const other of blockers) {
        if (other === wall) continue;
        const turn = cross(out, other.dir);
        if (Math.abs(turn) <= PARALLEL_SIN) {
          for (const [index, q] of [other.a, other.b].entries()) {
            const rel = sub(q, point);
            const s = dot(rel, out);
            if (s < 0 || Math.abs(cross(out, rel)) > AXIS_TOLERANCE_M) continue;
            const far = index === 0 ? other.b : other.a;
            if (dot(sub(far, q), out) < -EPS) continue;
            if (best === null || s < best.s) best = { s, other, key: `${wall.solid.id}:${end}|${other.solid.id}:${index}`, collinear: true };
          }
        } else if (Math.abs(turn) > 0.5 && walls.includes(other)) {
          const half = other.thickness / 2 / Math.abs(turn);
          const s = cross(sub(other.a, point), other.dir) / turn;
          if (s < -half) continue;
          const u = dot(sub(add(point, scale(out, s)), other.a), other.dir);
          if (u < -0.15 || u > other.length + 0.15) continue;
          const face = s - half;
          // The end already touches the crossing wall. If that wall ends here too it is a corner and the way out is free;
          // if it goes on, the end is a T joint and nothing lies beyond it.
          if (face < 0.01 && (u < 0.15 || u > other.length - 0.15)) continue;
          if (best === null || face < best.s) best = { s: face, other, key: `${wall.solid.id}:${end}|${other.solid.id}:x`, collinear: false };
        }
      }
      if (best === null || best.s < GAP_MIN_M || best.s > GAP_MAX_M) continue;
      // The same opening is found from both of its ends: it is kept once.
      const [first, second] = best.key.split('|');
      const key = best.collinear && walls.includes(best.other) ? [first, second].sort().join('|') : best.key;
      if (gaps.has(key)) continue;
      const to = add(point, scale(out, best.s));
      // A window laid over the opening already closes it.
      if (best.collinear && windows.some((window) => coversGap(window, point, to))) continue;
      gaps.set(key, {
        key,
        id: `${wall.solid.id}:${end}`,
        from: point,
        to,
        width: best.s,
        thickness: Math.max(wall.thickness, walls.includes(best.other) ? best.other.thickness : 0),
        height: walls.includes(best.other) ? Math.min(wall.height, best.other.height) : wall.height,
        host: wall.solid,
        collinear: best.collinear,
      });
    }
  }
  // One opening can be found from two ends whose neighbors lie a hair apart (a window end 1 cm from a wall end): it is kept once.
  const kept: Gap[] = [];
  for (const gap of gaps.values()) if (!kept.some((other) => sameSpan(other, gap))) kept.push(gap);
  return kept;
}

/** The wall nearest to a window on its own line (within `HOST_REACH_M`), whose thickness and height the window takes. */
function hostOf(window: Seg, walls: Seg[]): Seg | null {
  const middle = scale(add(window.a, window.b), 0.5);
  let best: { wall: Seg; distance: number } | null = null;
  for (const wall of walls) {
    if (Math.abs(cross(wall.dir, window.dir)) > PARALLEL_SIN) continue;
    const { v } = locate(wall, middle);
    if (Math.abs(v) > HOST_REACH_M) continue;
    const from = locate(wall, window.a).u;
    const to = locate(wall, window.b).u;
    const along = Math.max(0, Math.min(from, to) - wall.length, -Math.max(from, to));
    const distance = Math.hypot(along, v);
    if (distance <= HOST_REACH_M && (best === null || distance < best.distance)) best = { wall, distance };
  }
  return best?.wall ?? null;
}

/** The piece of the wall that stays once the windows laid over it are cut out: stretches along the wall, in meters. */
function remainingPieces(wall: Seg, windows: Seg[]): Piece[] {
  let pieces: Piece[] = [{ from: 0, to: wall.length }];
  for (const window of windows) {
    if (Math.abs(cross(wall.dir, window.dir)) > PARALLEL_SIN) continue;
    if (Math.abs(locate(wall, scale(add(window.a, window.b), 0.5)).v) > HOST_REACH_M) continue;
    const ends = [locate(wall, window.a).u, locate(wall, window.b).u];
    const cutFrom = Math.min(...ends);
    const cutTo = Math.max(...ends);
    if (Math.min(cutTo, wall.length) - Math.max(cutFrom, 0) <= CUT_MIN_M) continue;
    pieces = pieces.flatMap((piece) =>
      [
        { from: piece.from, to: Math.min(piece.to, cutFrom) },
        { from: Math.max(piece.from, cutTo), to: piece.to },
      ].filter((rest) => rest.to - rest.from > PIECE_MIN_M),
    );
  }
  return pieces;
}

/** How much each end of a wall is lengthened to close its joint: `[at a, at b]`, in meters. */
function jointExtensions(wall: Seg, walls: Seg[]): [number, number] {
  const result: [number, number] = [0, 0];
  for (const end of [0, 1] as const) {
    const point = end === 0 ? wall.a : wall.b;
    const out = scale(wall.dir, end === 0 ? -1 : 1);
    let extension = 0;
    for (const other of walls) {
      if (other === wall) continue;
      const turn = cross(out, other.dir);
      if (Math.abs(turn) > CROSSING_SIN) {
        if (locate(other, point).distance > JOINT_REACH_M) continue;
        const s = cross(sub(other.a, point), other.dir) / turn;
        extension = Math.max(extension, Math.min(JOINT_MAX_M, Math.max(0, s + other.thickness / 2 / Math.abs(turn))));
      } else if (Math.abs(turn) <= PARALLEL_SIN) {
        // Two collinear ends a hair apart: one wall that the measure cut in two.
        for (const q of [other.a, other.b]) {
          const rel = sub(q, point);
          const s = dot(rel, out);
          const far = q === other.a ? other.b : other.a;
          if (s > EPS && s <= SEAM_MAX_M && Math.abs(cross(out, rel)) <= AXIS_TOLERANCE_M && dot(sub(far, q), out) >= -EPS) extension = Math.max(extension, Math.min(JOINT_MAX_M, s / 2));
        }
      }
    }
    result[end] = extension;
  }
  return result;
}

const isMeasuredRole = (role: SolidRole | undefined) => role === undefined || role === 'sill' || role === 'door';

/**
 * True for the solids that stand for a measured shape. The others (glass, lintels, the second half of a cut wall) are
 * pieces added to close the model: they are drawn but never counted.
 */
export const isMeasuredPiece = (solid: Solid): boolean => isMeasuredRole(solid.role);

/** The nearest opening or wall to a door point, and the leaf (plus lintel) that goes there. `null` when nothing is in reach. */
function placeDoor(door: Solid & { kind: 'box' }, gaps: Gap[], walls: Seg[], used: Set<string>): Solid[] | null {
  const point = door.center;
  let bestGap: { gap: Gap; score: number } | null = null;
  for (const gap of gaps) {
    const distance = locate({ a: gap.from, dir: scale(sub(gap.to, gap.from), 1 / gap.width), length: gap.width }, point).distance;
    if (distance > DOOR_REACH_M) continue;
    // An opening that already has a door is the last choice: two points that close to each other are two doors in one frame.
    const score = distance + (used.has(gap.key) ? DOOR_REACH_M : 0);
    if (bestGap === null || score < bestGap.score) bestGap = { gap, score };
  }
  const flags = door.flags.filter((flag) => flag !== 'marker');
  const base = { shapeId: door.shapeId, conditionId: door.conditionId, base: 0 };

  if (bestGap) {
    const { gap } = bestGap;
    const first = !used.has(gap.key);
    used.add(gap.key);
    const leaf: WallSolid = { ...base, id: door.id, kind: 'wall', a: gap.from, b: gap.to, length: gap.width, height: DOOR_HEIGHT_M, thickness: DOOR_THICKNESS_M, flags, role: 'door' };
    const pieces: Solid[] = [leaf];
    if (first && gap.height - DOOR_HEIGHT_M > PIECE_MIN_M) {
      pieces.push({
        ...base,
        id: `${door.id}:lintel`,
        kind: 'wall',
        base: DOOR_HEIGHT_M,
        a: gap.from,
        b: gap.to,
        length: gap.width,
        height: gap.height - DOOR_HEIGHT_M,
        thickness: gap.thickness,
        flags,
        role: 'lintel',
        hostId: gap.host.conditionId,
      });
    }
    return pieces;
  }

  let bestWall: { wall: Seg; distance: number } | null = null;
  for (const wall of walls) {
    const { distance } = locate(wall, point);
    if (distance <= DOOR_REACH_M && (bestWall === null || distance < bestWall.distance)) bestWall = { wall, distance };
  }
  if (!bestWall) return null;
  const { wall } = bestWall;
  const along = locate(wall, point).u;
  if (along < -DOOR_ON_WALL_M || along > wall.length + DOOR_ON_WALL_M) {
    // The point is on the line of the wall but past its end: the door is in an opening that has no wall on the other side
    // (the neighbor was taken out). The leaf stands where the point is, clear of the wall, with its lintel.
    const half = DOOR_WIDTH_M / 2;
    const middle = along < 0 ? Math.min(along, -half) : Math.max(along, wall.length + half);
    const a = add(wall.a, scale(wall.dir, middle - half));
    const b = add(wall.a, scale(wall.dir, middle + half));
    const pieces: Solid[] = [
      { ...base, id: door.id, kind: 'wall', a, b, length: DOOR_WIDTH_M, height: DOOR_HEIGHT_M, thickness: DOOR_THICKNESS_M, flags, role: 'door' },
    ];
    if (wall.height - DOOR_HEIGHT_M > PIECE_MIN_M) {
      pieces.push({ ...base, id: `${door.id}:lintel`, kind: 'wall', base: DOOR_HEIGHT_M, a, b, length: DOOR_WIDTH_M, height: wall.height - DOOR_HEIGHT_M, thickness: wall.thickness, flags, role: 'lintel', hostId: wall.solid.conditionId });
    }
    return pieces;
  }
  // No opening: the door is set in the wall, at the nearest point, kept inside the wall.
  const width = Math.min(DOOR_WIDTH_M, wall.length);
  const middle = Math.min(Math.max(locate(wall, point).u, width / 2), wall.length - width / 2);
  const a = add(wall.a, scale(wall.dir, middle - width / 2));
  const b = add(wall.a, scale(wall.dir, middle + width / 2));
  return [{ ...base, id: door.id, kind: 'wall', a, b, length: width, height: DOOR_HEIGHT_M, thickness: wall.thickness + DOOR_PROUD_M, flags, role: 'door', hostId: wall.solid.conditionId }];
}

/** Box around every solid, with walls taken as they are drawn. */
function boundsOf(solids: Solid[]): Lift['bounds'] {
  // Same box as `liftSheet` makes, with the drawn ends of the walls instead of the measured ones.
  const drawn = solids.map((solid) => (solid.kind === 'wall' && solid.display ? { ...solid, a: solid.display.a, b: solid.display.b } : solid));
  return computeBounds(drawn);
}

/**
 * Closes the model that `liftSheet` returned. What it does, by what each partida is called (see `partidaRole`):
 *
 * - **Windows** (linear): each segment becomes a sill (0 to 0,9 m), a glass of 2 cm (0,9 to 2,1 m, drawn translucent)
 *   and a lintel (2,1 m up to the wall). Thickness and height are those of the nearest wall on the same line, within
 *   30 cm; without one, 15 cm and 2,4 m. A wall under a window drawn over it is cut so the window does not hide in it.
 * - **Doors** (count): the point goes to the nearest opening (two wall ends 0,6 to 2 m apart, or a wall end and the
 *   face of a crossing wall) within 1,5 m, as a leaf of 4 cm and 2 m plus a lintel up to the wall. Without an opening,
 *   the leaf is set in the nearest wall. With nothing in reach the marker stays.
 * - **Openings** of 1,2 m or less between two walls, with no window or door, get a lintel from 2 m.
 * - **Corners and joints**: each wall end less than 30 cm from another wall (its end or its axis) is lengthened to
 *   cover the joint, never more than 30 cm. Two collinear ends less than 35 cm apart meet half way.
 *
 * Partidas with another name, areas and anything without height are returned as they were. `pending` is kept (nothing
 * measured is dropped) and `bounds` is computed again, since the model grew.
 */
export function closeLift(lift: Lift, conditions: Condition[]): Lift {
  if (lift.solids.length === 0) return lift;
  const roleById = new Map(conditions.map((condition) => [condition.id, partidaRole(condition.name)]));
  const roleOf = (solid: Solid) => roleById.get(solid.conditionId) ?? null;

  const standing = (solid: Solid): solid is WallSolid => solid.kind === 'wall' && solid.height > 0 && solid.length > 0;
  const walls = lift.solids.filter((solid): solid is WallSolid => standing(solid) && roleOf(solid) === 'muro').map(segOf);
  const windows = lift.solids.filter((solid): solid is WallSolid => standing(solid) && roleOf(solid) === 'ventana').map(segOf);
  const doors = lift.solids.filter((solid): solid is Solid & { kind: 'box' } => solid.kind === 'box' && roleOf(solid) === 'puerta');
  if (walls.length === 0 && windows.length === 0 && doors.length === 0) return lift;

  const gaps = findGaps(walls, windows);
  const used = new Set<string>();
  const wallBySolid = new Map(walls.map((wall) => [wall.solid, wall]));
  const windowBySolid = new Map(windows.map((window) => [window.solid, window]));
  const doorBySolid = new Map(doors.map((door) => [door, placeDoor(door, gaps, walls, used)]));

  const solids: Solid[] = [];
  for (const solid of lift.solids) {
    const wall = wallBySolid.get(solid as WallSolid);
    const window = windowBySolid.get(solid as WallSolid);
    if (wall) {
      const [startExtra, endExtra] = jointExtensions(wall, walls);
      const pieces = remainingPieces(wall, windows);
      const along = (s: number) => add(wall.a, scale(wall.dir, s));
      const untouched = pieces.length === 1 && pieces[0].from === 0 && pieces[0].to === wall.length;
      if (untouched && startExtra === 0 && endExtra === 0) {
        solids.push(solid);
        continue;
      }
      if (pieces.length === 0) {
        solids.push({ ...wall.solid, display: { a: wall.a, b: wall.a, length: 0 } });
        continue;
      }
      pieces.forEach((piece, index) => {
        const from = piece.from === 0 ? -startExtra : piece.from;
        const to = piece.to === wall.length ? wall.length + endExtra : piece.to;
        const a = along(from);
        const b = along(to);
        const display = { a, b, length: to - from };
        if (index === 0) solids.push({ ...wall.solid, display });
        else solids.push(wallPiece(wall.solid, `${wall.solid.id}+${index}`, wall.a, wall.b, { role: 'split', display }));
      });
    } else if (window) {
      const host = hostOf(window, walls);
      const thickness = host?.thickness ?? FALLBACK_THICKNESS_M;
      const top = host?.height ?? FALLBACK_HEIGHT_M;
      const hostId = host?.solid.conditionId;
      solids.push({ ...window.solid, base: 0, height: SILL_M, thickness, role: 'sill', hostId });
      solids.push({ ...window.solid, id: `${window.solid.id}:glass`, base: SILL_M, height: HEAD_M - SILL_M, thickness: GLASS_THICKNESS_M, role: 'glass' });
      if (top - HEAD_M > PIECE_MIN_M) solids.push({ ...window.solid, id: `${window.solid.id}:lintel`, base: HEAD_M, height: top - HEAD_M, thickness, role: 'lintel', hostId });
    } else if (solid.kind === 'box' && doorBySolid.has(solid)) {
      solids.push(...(doorBySolid.get(solid) ?? [solid]));
    } else {
      solids.push(solid);
    }
  }

  // Openings left empty: a lintel over the narrow ones, so the wall reads as one above the passage.
  const withDoor = new Set(used);
  for (const gap of gaps) {
    if (!gap.collinear || withDoor.has(gap.key) || gap.width > LINTEL_GAP_MAX_M || gap.height - DOOR_HEIGHT_M <= PIECE_MIN_M) continue;
    solids.push({
      id: `${gap.id}:lintel`,
      shapeId: gap.host.shapeId,
      conditionId: gap.host.conditionId,
      kind: 'wall',
      base: DOOR_HEIGHT_M,
      flags: gap.host.flags,
      a: gap.from,
      b: gap.to,
      length: gap.width,
      height: gap.height - DOOR_HEIGHT_M,
      thickness: gap.thickness,
      role: 'lintel',
    });
  }

  return { solids, pending: lift.pending, sheet: lift.sheet, bounds: boundsOf(solids) };
}
