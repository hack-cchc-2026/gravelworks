import type { Condition, Point, Shape } from '../../api/types';
import { planToFitted } from '../coords';
import type { FitRect, ScreenPoint } from '../fit';

/*
 * Pure geometry of the shapes drawn over the sheet. Everything here works in pixels of the
 * fitted plan (the units of the nodes inside the viewer's sheet group, see viewContext.ts);
 * sizes that must stay constant on screen are divided by the zoom with `screenPx`.
 */

/** Stroke of lines and polygon outlines, in screen pixels. */
export const LINE_WIDTH_PX = 3;
/** Stroke of the shapes of the active partida, in screen pixels. */
export const ACTIVE_LINE_WIDTH_PX = 4;
/** Radius of a count mark, in screen pixels (about 12 px across). */
export const COUNT_RADIUS_PX = 6;
/** White outline of a count mark, in screen pixels. */
export const COUNT_OUTLINE_PX = 2;
/** Opacity of the fill of an area. */
export const AREA_FILL_OPACITY = 0.3;

/** A length in screen pixels as a length in fitted-plan pixels at this zoom. */
export function screenPx(px: number, zoom: number): number {
  return px / (zoom > 0 ? zoom : 1);
}

/** Normalized points as the flat [x0, y0, x1, y1, …] list of a Konva Line. */
export function flatPoints(points: Point[], fit: FitRect): number[] {
  return points.flatMap((point) => {
    const p = planToFitted(point, fit);
    return [p.x, p.y];
  });
}

/**
 * A `lineBezier` as the flat [start, control 1, control 2, end] list of a Konva Line with
 * `bezier`. The control points of the API are relative to `points[0]`. Without two control
 * points the curve is drawn as the straight segment.
 */
export function bezierPoints(shape: Shape, fit: FitRect): number[] {
  const [start, end] = shape.points;
  const controls = shape.meta.control_points;
  if (!start || !end || !controls || controls.length < 2) return flatPoints(shape.points.slice(0, 2), fit);
  const absolute = controls.slice(0, 2).map((c) => ({ x: start.x + c.x, y: start.y + c.y }));
  return flatPoints([start, absolute[0], absolute[1], end], fit);
}

/** The outline of a polygon followed by its backouts, each ring in fitted pixels. */
export function polygonRings(shape: Shape, fit: FitRect): ScreenPoint[][] {
  const rings = [shape.points, ...(shape.meta.backouts ?? [])];
  return rings.filter((ring) => ring.length >= 3).map((ring) => ring.map((point) => planToFitted(point, fit)));
}

/** SVG path data with one closed subpath per ring: filled with `evenodd`, the backouts are holes. */
export function ringsToPathData(rings: ScreenPoint[][]): string {
  return rings
    .map((ring) => ring.map((p, i) => `${i === 0 ? 'M' : 'L'}${round(p.x)} ${round(p.y)}`).join(' ') + ' Z')
    .join(' ');
}

const round = (value: number) => Math.round(value * 1000) / 1000;

/** "#RRGGBB" (or "#RGB") with an alpha, as rgba(). Anything else is returned untouched. */
export function withAlpha(color: string, alpha: number): string {
  const hex = color.trim().replace(/^#/, '');
  const full = hex.length === 3 ? [...hex].map((c) => c + c).join('') : hex;
  if (!/^[0-9a-f]{6}$/i.test(full)) return color;
  const [r, g, b] = [0, 2, 4].map((i) => Number.parseInt(full.slice(i, i + 2), 16));
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export type DrawableShape = { shape: Shape; color: string };

/**
 * Drawing tier of each type, bottom first: areas under lines, count marks on top, so a
 * line lying on the outline of an area (a wall around a slab) stays visible.
 */
const TIER: Record<Shape['type'], number> = { polygon: 0, line: 1, lineBezier: 1, countItem: 2 };

/**
 * The shapes that can be drawn, bottom first (by tier, then `z_index`, ties keep the API
 * order), each with the colour of its partida. A shape whose partida is not known is skipped.
 */
export function drawableShapes(shapes: Shape[], conditions: Condition[]): DrawableShape[] {
  const colors = new Map(conditions.map((condition) => [condition.id, condition.color]));
  return shapes
    .map((shape, order) => ({ shape, order, color: colors.get(shape.condition_id) }))
    .filter((item): item is { shape: Shape; order: number; color: string } => item.color !== undefined)
    .sort(
      (a, b) =>
        (TIER[a.shape.type] ?? 1) - (TIER[b.shape.type] ?? 1) ||
        a.shape.z_index - b.shape.z_index ||
        a.order - b.order,
    )
    .map(({ shape, color }) => ({ shape, color }));
}
