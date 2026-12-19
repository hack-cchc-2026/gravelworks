import type { Point, Shape } from '../../api/types';

/**
 * A line being drawn: the points clicked so far, for one partida. Nothing is saved while
 * the chain is open; finishing it saves one `line` shape per segment in a single gesture.
 */
export type LineChain = { conditionId: string; points: Point[] };

/** A click of the line tool: the chain grows from its last point (or starts, for another partida). */
export function extendChain(chain: LineChain | null, conditionId: string, point: Point): LineChain {
  if (!chain || chain.conditionId !== conditionId) return { conditionId, points: [point] };
  return { conditionId, points: [...chain.points, point] };
}

/** Backspace or Ctrl+Z while drawing: the last point goes; an empty chain is no chain. */
export function dropLastPoint(chain: LineChain | null): LineChain | null {
  if (!chain || chain.points.length <= 1) return null;
  return { ...chain, points: chain.points.slice(0, -1) };
}

export function chainSegments(chain: LineChain | null): [Point, Point][] {
  if (!chain) return [];
  return chain.points.slice(1).map((point, i) => [chain.points[i], point]);
}

type ShapeFactory = { pageId: string; zIndex: number; newId: () => string };

/** The shapes saved when the chain finishes: one 2-point `line` per segment. */
export function chainShapes(chain: LineChain | null, { pageId, zIndex, newId }: ShapeFactory): Shape[] {
  if (!chain) return [];
  return chainSegments(chain).map(([from, to]) => ({
    id: newId(),
    page_id: pageId,
    condition_id: chain.conditionId,
    type: 'line',
    points: [from, to],
    meta: {},
    z_index: zIndex,
  }));
}

export function countShape(conditionId: string, point: Point, { pageId, zIndex, newId }: ShapeFactory): Shape {
  return {
    id: newId(),
    page_id: pageId,
    condition_id: conditionId,
    type: 'countItem',
    points: [point],
    meta: {},
    z_index: zIndex,
  };
}

/** z_index of a new shape: on top of everything on the sheet. */
export function nextZIndex(shapes: Shape[]): number {
  return shapes.reduce((max, shape) => Math.max(max, shape.z_index), -1) + 1;
}
