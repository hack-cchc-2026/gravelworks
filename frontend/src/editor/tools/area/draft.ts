import type { Point, Shape } from '../../../api/types';

/*
 * An outline being drawn: an area of a partida, or a hole in an area already saved
 * (`parentId`). Nothing is saved while it is open; closing it saves it in one gesture.
 */
export type OutlineDraft =
  | { kind: 'area'; conditionId: string; points: Point[] }
  | { kind: 'backout'; parentId: string; points: Point[] };

/** Backspace or Ctrl+Z while drawing: the last point goes; an empty outline is no outline. */
export function dropLastOutlinePoint(draft: OutlineDraft | null): OutlineDraft | null {
  if (!draft || draft.points.length <= 1) return null;
  return { ...draft, points: draft.points.slice(0, -1) };
}

type ShapeFactory = { pageId: string; zIndex: number; newId: () => string };

/** The `polygon` saved when an area closes: no holes yet. */
export function areaShape(conditionId: string, points: Point[], { pageId, zIndex, newId }: ShapeFactory): Shape {
  return {
    id: newId(),
    page_id: pageId,
    condition_id: conditionId,
    type: 'polygon',
    points,
    meta: { backouts: [] },
    z_index: zIndex,
  };
}

/** The area with one more hole, same id: saved as one upsert. */
export function withBackout(area: Shape, hole: Point[]): Shape {
  return { ...area, meta: { ...area.meta, backouts: [...(area.meta.backouts ?? []), hole] } };
}
