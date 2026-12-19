import type { Point, Shape } from '../api/types';

/**
 * What is drawn on one sheet and not on the other. Shapes of two sheets never share an id, so they are paired by what
 * they are: partida, type and geometry.
 */
export type ShapeChange =
  /** The whole shape has no counterpart. */
  | 'whole'
  /** The outline is the same and only these rings differ (indices of `meta.backouts`, counted from 0). */
  | number[];

export type SheetChanges = ReadonlyMap<string, ShapeChange>;

export type Changes = {
  before: SheetChanges;
  after: SheetChanges;
  /** Partidas with at least one shape that changed on either sheet. */
  conditionIds: ReadonlySet<string>;
};

export const NO_CHANGES: Changes = { before: new Map(), after: new Map(), conditionIds: new Set() };

/** Two points closer than this (share of the sheet) are the same point. */
export const MATCH_TOLERANCE = 0.002;

const samePoint = (a: Point, b: Point) => Math.abs(a.x - b.x) <= MATCH_TOLERANCE && Math.abs(a.y - b.y) <= MATCH_TOLERANCE;

/** The same set of points, whatever the order they were drawn in. */
function samePoints(a: readonly Point[], b: readonly Point[]): boolean {
  if (a.length !== b.length) return false;
  const used = new Array<boolean>(b.length).fill(false);
  return a.every((point) => {
    const found = b.findIndex((other, i) => !used[i] && samePoint(point, other));
    if (found < 0) return false;
    used[found] = true;
    return true;
  });
}

const sameOutline = (a: Shape, b: Shape) =>
  a.condition_id === b.condition_id &&
  a.type === b.type &&
  samePoints(a.points, b.points) &&
  samePoints(a.meta.control_points ?? [], b.meta.control_points ?? []);

/** Indices of the rings of `a` that `b` does not have. */
function ringsOnlyIn(a: readonly Point[][], b: readonly Point[][]): number[] {
  const used = new Array<boolean>(b.length).fill(false);
  return a.flatMap((ring, index) => {
    const found = b.findIndex((other, i) => !used[i] && samePoints(ring, other));
    if (found < 0) return [index];
    used[found] = true;
    return [];
  });
}

export function changedShapes(before: readonly Shape[], after: readonly Shape[]): Changes {
  const was = new Map<string, ShapeChange>();
  const now = new Map<string, ShapeChange>();
  const conditionIds = new Set<string>();
  const taken = new Array<boolean>(after.length).fill(false);

  for (const shape of before) {
    const candidates = after.flatMap((other, i) => (!taken[i] && sameOutline(shape, other) ? [i] : []));
    const rings = shape.meta.backouts ?? [];
    // Prefer the counterpart with the same holes.
    const identical = candidates.find((i) => {
      const otherRings = after[i].meta.backouts ?? [];
      return rings.length === otherRings.length && ringsOnlyIn(rings, otherRings).length === 0;
    });
    const match = identical ?? candidates[0];
    if (match === undefined) {
      was.set(shape.id, 'whole');
      conditionIds.add(shape.condition_id);
      continue;
    }
    taken[match] = true;
    const otherRings = after[match].meta.backouts ?? [];
    const lost = ringsOnlyIn(rings, otherRings);
    const gained = ringsOnlyIn(otherRings, rings);
    if (lost.length > 0) was.set(shape.id, lost);
    if (gained.length > 0) now.set(after[match].id, gained);
    if (lost.length > 0 || gained.length > 0) conditionIds.add(shape.condition_id);
  }

  after.forEach((shape, i) => {
    if (taken[i]) return;
    now.set(shape.id, 'whole');
    conditionIds.add(shape.condition_id);
  });

  return { before: was, after: now, conditionIds };
}
