import { formatArea, formatLength, LABEL_FONT_PX, LABEL_LINE_PX, LABEL_PADDING_PX } from '../tools/measureLabels';
import type { FitRect } from '../fit';
import { rectInsideRings, rectsOverlap, type XY } from './geometry';
import type { Room } from './recintos';

/*
 * The label written inside each room: its name, the sides of its enclosing rectangle and its
 * area. Its size is fixed on screen, so what changes with the zoom is how much of it fits: the
 * three lines, the name and the area, the area alone, or nothing. Pure: the layer only draws what
 * comes out of here. A label goes inside its room and never over another label.
 */

export type RoomLabelLevel = 'full' | 'medium' | 'small';

/** From the most to the least text. */
export const LEVELS: readonly RoomLabelLevel[] = ['full', 'medium', 'small'];

/** Space kept between two labels, in screen pixels. */
export const LABEL_GAP_PX = 3;

/** "3,43 × 5,01 m": the shorter side first. */
export function formatBox(box: { short: number; long: number }): string {
  return `${formatLength(box.short).replace(/ m$/, '')} × ${formatLength(box.long)}`;
}

/**
 * The lines of a label at a level. Without a scale there are no measures to write, so only the
 * name is left (a room with neither writes nothing).
 */
export function roomLabelLines(room: Room, level: RoomLabelLevel): string[] {
  const lines: string[] = [];
  if (level !== 'small' && room.name) lines.push(room.name);
  if (level === 'full' && room.box) lines.push(formatBox(room.box));
  if (room.areaM2 !== null) lines.push(formatArea(room.areaM2));
  return lines;
}

const GLYPH_EM: Record<string, number> = { ',': 0.28, '.': 0.28, ' ': 0.28, m: 0.88, '²': 0.33, '×': 0.58, i: 0.24, l: 0.24, '1': 0.56 };

/** Width and height of a label in screen pixels: an estimate from the glyph widths of Arial, a bit wide on purpose. */
export function roomLabelSize(lines: readonly string[]): { width: number; height: number } {
  const widest = Math.max(
    0,
    ...lines.map((line) =>
      [...line].reduce((sum, char) => sum + (GLYPH_EM[char] ?? (/\d/.test(char) ? 0.56 : /[A-ZÁÉÍÓÚÑ]/.test(char) ? 0.72 : 0.58)), 0),
    ),
  );
  return {
    width: Math.ceil(widest * LABEL_FONT_PX) + 2 * LABEL_PADDING_PX,
    height: lines.length * LABEL_LINE_PX + 2 * LABEL_PADDING_PX - 4,
  };
}

export type PlacedRoomLabel = {
  id: string;
  level: RoomLabelLevel;
  lines: string[];
  /** Whether the first line is the name (drawn in bold). */
  named: boolean;
  /** Centre, in pixels of the fitted plan (the units of the viewer's sheet group). */
  x: number;
  y: number;
  /** Size on screen, in pixels. */
  width: number;
  height: number;
};

/**
 * Places the labels of the rooms at this zoom. Rooms go in the order given, so the first ones
 * win a spot (the caller puts the highlighted room, then the largest, first). For each room the
 * fullest level whose rectangle lies inside the room and does not touch a label already placed is
 * used; if none does, the room has no label at this zoom.
 */
export function layoutRoomLabels(rooms: readonly Room[], fit: FitRect, zoom: number): PlacedRoomLabel[] {
  if (!(zoom > 0) || !(fit.width > 0) || !(fit.height > 0)) return [];
  const placed: PlacedRoomLabel[] = [];
  const taken: { x: number; y: number; width: number; height: number }[] = [];
  for (const room of rooms) {
    const screen = (p: { x: number; y: number }): XY => ({ x: p.x * fit.width * zoom, y: p.y * fit.height * zoom });
    const center = screen(room.anchor);
    const rings = room.rings.map((ring) => ring.map(screen));
    let last = '';
    for (const level of LEVELS) {
      const lines = roomLabelLines(room, level);
      const key = lines.join('\n');
      if (lines.length === 0 || key === last) continue;
      last = key;
      const { width, height } = roomLabelSize(lines);
      const rect = { x: center.x, y: center.y, width, height };
      if (!rectInsideRings(center, width, height, rings)) continue;
      if (taken.some((other) => rectsOverlap(rect, other, LABEL_GAP_PX))) continue;
      taken.push(rect);
      placed.push({
        id: room.id,
        level,
        lines,
        named: level !== 'small' && room.name !== null,
        x: room.anchor.x * fit.width,
        y: room.anchor.y * fit.height,
        width,
        height,
      });
      break;
    }
  }
  return placed;
}

/** The order labels are placed in: the highlighted room first, then the largest. */
export function labelPriority(rooms: readonly Room[], highlightId: string | null): Room[] {
  return [...rooms].sort((a, b) => Number(b.id === highlightId) - Number(a.id === highlightId) || (b.areaM2 ?? 0) - (a.areaM2 ?? 0));
}
