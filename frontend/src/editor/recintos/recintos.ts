import type { Condition, Page, Point, Shape } from '../../api/types';
import { metersPerPx } from '../tools/measureLabels';
import { interiorPoint, orientedBox, polygonArea, ringPerimeter, type XY } from './geometry';
import { isSlabRole, roleMap } from './roles';
import { roomsFromWalls, type DerivedRoom } from './walls';

/*
 * The rooms (recintos) of a sheet. Two sources, never mixed:
 *
 * - areas drawn by hand: a polygon of a partida that is not a slab, floor, raft or roof is a room, and if the
 *   sheet has any, they are the rooms (the person drew them);
 * - otherwise the closed regions that the wall and partition lines make (walls.ts).
 *
 * The polygons of a slab, raft, floor or roof (by the name of the partida, as in the 3D view) are never rooms:
 * they are the surface of the slab, a line of its own that does not add to the rooms (`slabsOf`).
 *
 * The name is the person's and lives in the browser (namesStore.ts): the API keeps no free field on a shape
 * (`meta` rejects unknown keys). A drawn room is named by the id of its shape; a room from the walls by a key from
 * its centroid, so the name follows the room when a measurement moves a wall a few centimetres. The measures follow
 * the sheet's own scale; without one they are null, never 0.
 */

/** Longest name accepted. */
export const NAME_MAX = 40;

/** A name found for a room within this distance of where it was saved, in metres. */
const NAME_FOLLOWS_M = 0.5;
/** Colour of the label border of a room that comes from the walls (no partida of its own). */
export const WALLS_ROOM_COLOR = '#6B7280';

export type RoomSource = 'drawn' | 'walls';

export type Room = {
  /** The id of the drawn shape, or the key from the centroid for a room from the walls. */
  id: string;
  source: RoomSource;
  /** What the person wrote, trimmed; null when it has none. */
  name: string | null;
  /** The key the name is saved under now; differs from `id` when the room moved a little. */
  storedKey: string | null;
  conditionId: string;
  conditionName: string;
  color: string;
  areaM2: number | null;
  perimeterM: number | null;
  /** Sides of the enclosing rectangle, free to turn, in metres. */
  box: { short: number; long: number } | null;
  /** Where the label goes: inside the room, in normalized coordinates. */
  anchor: Point;
  /** The outline then its holes, in normalized coordinates. */
  rings: Point[][];
};

/** The polygon of a slab, raft, floor or roof: a surface, not a room. */
export type Slab = { id: string; conditionName: string; areaM2: number | null; perimeterM: number | null };

/** A name as it is kept: single spaces, no more than `NAME_MAX` characters. Empty is no name. */
export function cleanName(value: string): string {
  return value.replace(/\s+/g, ' ').trim().slice(0, NAME_MAX).trim();
}

function validRing(ring: readonly Point[]): boolean {
  return ring.length >= 3 && ring.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y));
}

type Frame = { width: number; height: number; mpp: number | null };

function frameOf(page: Page): Frame {
  const sized = page.width_px !== null && page.height_px !== null && page.width_px > 0 && page.height_px > 0;
  return sized ? { width: page.width_px as number, height: page.height_px as number, mpp: metersPerPx(page) } : { width: 1, height: 1, mpp: null };
}

/** The measures of a polygon (outline and backouts) at the scale of the sheet. */
function measureRings(rings: readonly Point[][], { width, height, mpp }: Frame) {
  const pxRings = rings.map((ring) => ring.map((p): XY => ({ x: p.x * width, y: p.y * height })));
  const box = orientedBox(pxRings[0]);
  return {
    pxRings,
    areaM2: mpp === null ? null : polygonArea(pxRings) * mpp * mpp,
    perimeterM: mpp === null ? null : pxRings.reduce((sum, ring) => sum + ringPerimeter(ring), 0) * mpp,
    box: mpp === null || !box ? null : { short: box.short * mpp, long: box.long * mpp },
  };
}

type DrawnPolygon = { shape: Shape; condition: Condition; slab: boolean };

function polygonsOf(shapes: readonly Shape[], conditions: readonly Condition[]): DrawnPolygon[] {
  const byId = new Map(conditions.map((condition) => [condition.id, condition]));
  const roles = roleMap(conditions);
  const polygons: DrawnPolygon[] = [];
  for (const shape of shapes) {
    const condition = byId.get(shape.condition_id);
    if (shape.type !== 'polygon' || !condition || !validRing(shape.points)) continue;
    polygons.push({ shape, condition, slab: isSlabRole(roles.get(condition.id) ?? null) });
  }
  return polygons;
}

/** The slabs, rafts, floors and roofs of the sheet, with the area written on the plan: a line of their own in the table. */
export function slabsOf(shapes: readonly Shape[], conditions: readonly Condition[], page: Page): Slab[] {
  const frame = frameOf(page);
  return polygonsOf(shapes, conditions)
    .filter((polygon) => polygon.slab)
    .map(({ shape, condition }) => {
      const { areaM2, perimeterM } = measureRings([shape.points, ...(shape.meta.backouts ?? []).filter(validRing)], frame);
      return { id: shape.id, conditionName: condition.name, areaM2, perimeterM };
    });
}

// The rooms from the walls take time (a grid is filled): kept for the same shapes, partidas and sheet.
let derived: { shapes: readonly Shape[]; conditions: readonly Condition[]; page: Page; rooms: DerivedRoom[] } | null = null;

function derivedRooms(shapes: readonly Shape[], conditions: readonly Condition[], page: Page): DerivedRoom[] {
  if (derived && derived.shapes === shapes && derived.conditions === conditions && derived.page === page) return derived.rooms;
  const rooms = roomsFromWalls(shapes, conditions, page);
  derived = { shapes, conditions, page, rooms };
  return rooms;
}

/**
 * The name of each room from the walls: under its own key, or else under the nearest saved key of that kind
 * within half a metre that no other room claims (a measurement moved the walls a little).
 */
function namesFollowing(rooms: readonly DerivedRoom[], names: Readonly<Record<string, string>>, { width, height, mpp }: Frame): Map<string, string> {
  const found = new Map<string, string>();
  const claimed = new Set(rooms.map((room) => room.key).filter((key) => names[key]));
  const parse = (key: string): XY | null => {
    const [, x, y] = key.split(':');
    return key.startsWith('c:') && Number.isFinite(Number(x)) && Number.isFinite(Number(y)) ? { x: Number(x) / 1000, y: Number(y) / 1000 } : null;
  };
  const loose = Object.keys(names).filter((key) => parse(key) !== null && !claimed.has(key));
  const taken = new Set<string>();
  for (const room of rooms) {
    if (names[room.key]) {
      found.set(room.key, room.key);
      continue;
    }
    const at = parse(room.key);
    if (!at || mpp === null) continue;
    let best: { key: string; distance: number } | null = null;
    for (const key of loose) {
      const other = parse(key) as XY;
      const distance = Math.hypot((other.x - at.x) * width * mpp, (other.y - at.y) * height * mpp);
      if (!taken.has(key) && distance <= NAME_FOLLOWS_M && (best === null || distance < best.distance)) best = { key, distance };
    }
    if (best) {
      taken.add(best.key);
      found.set(room.key, best.key);
    }
  }
  return found;
}

/**
 * The rooms of the sheet, in reading order (rows from the top, left to right inside a row). `names` maps the
 * id of a drawn room, or the key of a room from the walls, to its name; names of rooms that are gone are ignored.
 */
export function roomsOf(shapes: readonly Shape[], conditions: readonly Condition[], page: Page, names: Readonly<Record<string, string>>): Room[] {
  const frame = frameOf(page);
  const drawn = polygonsOf(shapes, conditions).filter((polygon) => !polygon.slab);
  const rooms: Room[] = [];

  if (drawn.length > 0) {
    for (const { shape, condition } of drawn) {
      const rings = [shape.points, ...(shape.meta.backouts ?? []).filter(validRing)];
      const { pxRings, areaM2, perimeterM, box } = measureRings(rings, frame);
      const anchorPx = interiorPoint(pxRings) ?? pxRings[0][0];
      const name = cleanName(names[shape.id] ?? '') || null;
      rooms.push({
        id: shape.id,
        source: 'drawn',
        name,
        storedKey: name ? shape.id : null,
        conditionId: condition.id,
        conditionName: condition.name,
        color: condition.color,
        areaM2,
        perimeterM,
        box,
        anchor: { x: anchorPx.x / frame.width, y: anchorPx.y / frame.height },
        rings,
      });
    }
  } else {
    const fromWalls = derivedRooms(shapes, conditions, page);
    const keys = namesFollowing(fromWalls, names, frame);
    for (const room of fromWalls) {
      const storedKey = keys.get(room.key) ?? null;
      const name = storedKey ? cleanName(names[storedKey] ?? '') || null : null;
      rooms.push({
        id: room.key,
        source: 'walls',
        name,
        storedKey: name ? storedKey : null,
        conditionId: '',
        conditionName: 'Muros y tabiques',
        color: WALLS_ROOM_COLOR,
        areaM2: room.areaM2,
        perimeterM: room.perimeterM,
        box: room.box,
        anchor: room.anchor,
        rings: room.rings,
      });
    }
  }
  return rooms.sort(readingOrder);
}

/** Rows of about 4 % of the sheet's height, then left to right. */
const ROW_BAND = 0.04;

function readingOrder(a: Room, b: Room): number {
  return Math.round(a.anchor.y / ROW_BAND) - Math.round(b.anchor.y / ROW_BAND) || a.anchor.x - b.anchor.x || a.id.localeCompare(b.id);
}

/**
 * What to save to give a room a name: the name under the key of the room now, and the old key emptied if the
 * name had been found under another one (so it does not come back for a neighbour).
 */
export function renamePatch(room: Pick<Room, 'id' | 'storedKey'>, name: string): Record<string, string> {
  const patch: Record<string, string> = { [room.id]: name };
  if (room.storedKey && room.storedKey !== room.id) patch[room.storedKey] = '';
  return patch;
}

/**
 * Names for the rooms that have none: «Recinto 1», «Recinto 2», in the order given (reading
 * order), skipping the numbers already taken. Returns only what changes; named rooms are kept.
 */
export function suggestNames(rooms: readonly Room[]): Record<string, string> {
  const taken = new Set(rooms.flatMap((room) => (room.name ? [room.name.toLowerCase()] : [])));
  const patch: Record<string, string> = {};
  let next = 1;
  for (const room of rooms) {
    if (room.name) continue;
    while (taken.has(`recinto ${next}`)) next += 1;
    patch[room.id] = `Recinto ${next}`;
    taken.add(`recinto ${next}`);
  }
  return patch;
}
