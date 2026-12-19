import type { Condition, Page, Point, Shape } from '../../api/types';
import { metersPerPx } from '../tools/measureLabels';
import { interiorPoint, orientedBox, polygonArea, ringPerimeter, type XY } from './geometry';

/*
 * The rooms (recintos) of a sheet: every area shape (polygon) is one. The name is the person's
 * and lives in the browser (namesStore.ts): the API keeps no free field on a shape (`meta` rejects
 * unknown keys). The measures follow the sheet's own scale, the same as the area written on the
 * plan (measureLabels.ts); without a scale they are null, never 0.
 */

/** Longest name accepted. */
export const NAME_MAX = 40;

export type Room = {
  id: string;
  /** What the person wrote, trimmed; null when it has none. */
  name: string | null;
  conditionId: string;
  conditionName: string;
  color: string;
  areaM2: number | null;
  perimeterM: number | null;
  /** Sides of the enclosing rectangle, free to turn, in metres. */
  box: { short: number; long: number } | null;
  /** Where the label goes: inside the polygon, in normalized coordinates. */
  anchor: Point;
  /** The outline then its backouts, in normalized coordinates. */
  rings: Point[][];
};

/** A name as it is kept: single spaces, no more than `NAME_MAX` characters. Empty is no name. */
export function cleanName(value: string): string {
  return value.replace(/\s+/g, ' ').trim().slice(0, NAME_MAX).trim();
}

function validRing(ring: readonly Point[]): boolean {
  return ring.length >= 3 && ring.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y));
}

/**
 * The rooms of the sheet, in reading order (rows from the top, left to right inside a row).
 * `names` maps a shape id to its name; a name of a shape that is gone is ignored.
 */
export function roomsOf(shapes: readonly Shape[], conditions: readonly Condition[], page: Page, names: Readonly<Record<string, string>>): Room[] {
  const byId = new Map(conditions.map((condition) => [condition.id, condition]));
  const sized = page.width_px !== null && page.height_px !== null && page.width_px > 0 && page.height_px > 0;
  const [width, height] = sized ? [page.width_px as number, page.height_px as number] : [1, 1];
  const mpp = sized ? metersPerPx(page) : null;
  const toPx = (p: Point): XY => ({ x: p.x * width, y: p.y * height });

  const rooms: Room[] = [];
  for (const shape of shapes) {
    if (shape.type !== 'polygon' || !validRing(shape.points)) continue;
    const condition = byId.get(shape.condition_id);
    if (!condition) continue;
    const rings = [shape.points, ...(shape.meta.backouts ?? []).filter(validRing)];
    const pxRings = rings.map((ring) => ring.map(toPx));
    const inside = interiorPoint(pxRings);
    const anchorPx = inside ?? toPx(shape.points[0]);
    const box = orientedBox(pxRings[0]);
    rooms.push({
      id: shape.id,
      name: cleanName(names[shape.id] ?? '') || null,
      conditionId: condition.id,
      conditionName: condition.name,
      color: condition.color,
      areaM2: mpp === null ? null : polygonArea(pxRings) * mpp * mpp,
      perimeterM: mpp === null ? null : pxRings.reduce((sum, ring) => sum + ringPerimeter(ring), 0) * mpp,
      box: mpp === null || !box ? null : { short: box.short * mpp, long: box.long * mpp },
      anchor: { x: anchorPx.x / width, y: anchorPx.y / height },
      rings,
    });
  }
  return rooms.sort(readingOrder);
}

/** Rows of about 4 % of the sheet's height, then left to right. */
const ROW_BAND = 0.04;

function readingOrder(a: Room, b: Room): number {
  return Math.round(a.anchor.y / ROW_BAND) - Math.round(b.anchor.y / ROW_BAND) || a.anchor.x - b.anchor.x || a.id.localeCompare(b.id);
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
