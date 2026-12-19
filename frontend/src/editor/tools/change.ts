import type { Shape, ShapesBatchRequest } from '../../api/types';

/*
 * A gesture on the shapes of one sheet, as the shapes before and after it. Creating is
 * `{ before: [], after: [new] }`, deleting `{ before: [old], after: [] }` and editing (FE-08:
 * a backout, a moved vertex) `{ before: [old], after: [edited] }` with the same id. One change
 * is one `shapes:batch` call and one step of undo; undoing sends the inverted change.
 */
export type Change = { before: Shape[]; after: Shape[] };

/** Most steps kept for undo (older ones are dropped). */
export const HISTORY_CAP = 100;

export function isEmptyChange(change: Change): boolean {
  return change.before.length === 0 && change.after.length === 0;
}

/** Ids that exist before the change and not after it. */
export function deletedIds(change: Change): string[] {
  const kept = new Set(change.after.map((shape) => shape.id));
  return change.before.filter((shape) => !kept.has(shape.id)).map((shape) => shape.id);
}

/** The `shapes:batch` body of the change: upsert what is after, delete what is gone. */
export function toBatchRequest(change: Change): ShapesBatchRequest {
  return { upserts: change.after, deletes: deletedIds(change) };
}

export function invertChange(change: Change): Change {
  return { before: change.after, after: change.before };
}

/** Partidas whose quantities the change touches on this sheet. */
export function affectedConditionIds(change: Change): Set<string> {
  return new Set([...change.before, ...change.after].map((shape) => shape.condition_id));
}

/** The change applied to a list of shapes: deleted ids removed, the rest upserted by id in place. */
export function applyChange(shapes: Shape[], change: Change): Shape[] {
  return upsertShapes(removeShapes(shapes, deletedIds(change)), change.after);
}

export function removeShapes(shapes: Shape[], ids: string[]): Shape[] {
  if (ids.length === 0) return shapes;
  const gone = new Set(ids);
  return shapes.filter((shape) => !gone.has(shape.id));
}

export function upsertShapes(shapes: Shape[], incoming: Shape[]): Shape[] {
  if (incoming.length === 0) return shapes;
  const byId = new Map(incoming.map((shape) => [shape.id, shape]));
  const result = shapes.map((shape) => {
    const replacement = byId.get(shape.id);
    if (!replacement) return shape;
    byId.delete(shape.id);
    return replacement;
  });
  return [...result, ...byId.values()];
}

/** Undo and redo stacks of one sheet, oldest first. */
export type History = { undo: Change[]; redo: Change[] };

export const EMPTY_HISTORY: History = { undo: [], redo: [] };

const capped = (steps: Change[]) => (steps.length > HISTORY_CAP ? steps.slice(steps.length - HISTORY_CAP) : steps);

/** A new gesture: on top of the undo stack, and whatever could be redone is gone. */
export function recordChange(history: History, change: Change): History {
  return { undo: capped([...history.undo, change]), redo: [] };
}

/** Takes the step to undo; it goes to the redo stack only once the server accepted the inverse. */
export function takeUndo(history: History): { change: Change; history: History } | null {
  const change = history.undo.at(-1);
  if (!change) return null;
  return { change, history: { ...history, undo: history.undo.slice(0, -1) } };
}

export function takeRedo(history: History): { change: Change; history: History } | null {
  const change = history.redo.at(-1);
  if (!change) return null;
  return { change, history: { ...history, redo: history.redo.slice(0, -1) } };
}

/** An undone step, ready to be redone. */
export function pushRedo(history: History, change: Change): History {
  return { ...history, redo: capped([...history.redo, change]) };
}

/** A redone step, ready to be undone again; the rest of the redo stack stays. */
export function pushUndo(history: History, change: Change): History {
  return { ...history, undo: capped([...history.undo, change]) };
}
