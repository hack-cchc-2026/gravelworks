// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { Shape } from '../../api/types';
import {
  affectedConditionIds,
  deletedIds,
  isEmptyChange,
  removeShapes,
  upsertShapes,
  applyChange,
  EMPTY_HISTORY,
  HISTORY_CAP,
  invertChange,
  pushRedo,
  pushUndo,
  recordChange,
  takeRedo,
  takeUndo,
  toBatchRequest,
  type Change,
} from './change';

const shape = (id: string, condition = 'c1', x = 0): Shape => ({
  id,
  page_id: 'p',
  condition_id: condition,
  type: 'countItem',
  points: [{ x, y: 0 }],
  meta: {},
  z_index: 0,
});

const create = (id: string): Change => ({ before: [], after: [shape(id)] });

describe('toBatchRequest', () => {
  it('upserts the created shapes', () => {
    expect(toBatchRequest(create('a'))).toEqual({ upserts: [shape('a')], deletes: [] });
  });

  it('deletes the shapes that are gone', () => {
    expect(toBatchRequest({ before: [shape('a'), shape('b')], after: [] })).toEqual({
      upserts: [],
      deletes: ['a', 'b'],
    });
  });

  it('upserts an edited shape without deleting it', () => {
    const edited = shape('a', 'c1', 0.5);
    expect(toBatchRequest({ before: [shape('a')], after: [edited] })).toEqual({ upserts: [edited], deletes: [] });
  });
});

describe('invertChange', () => {
  it('turns a creation into the deletion of the same ids', () => {
    expect(toBatchRequest(invertChange(create('a')))).toEqual({ upserts: [], deletes: ['a'] });
  });

  it('turns a deletion into upserting the same shapes with their ids', () => {
    expect(toBatchRequest(invertChange({ before: [shape('a')], after: [] }))).toEqual({
      upserts: [shape('a')],
      deletes: [],
    });
  });

  it('turns an edit into upserting the previous version', () => {
    const edited = shape('a', 'c1', 0.5);
    expect(toBatchRequest(invertChange({ before: [shape('a')], after: [edited] })).upserts).toEqual([shape('a')]);
  });
});

describe('applyChange', () => {
  it('removes, replaces in place and appends', () => {
    const list = [shape('a'), shape('b'), shape('c')];
    const result = applyChange(list, { before: [shape('a'), shape('b')], after: [shape('b', 'c1', 0.5), shape('d')] });
    expect(result.map((s) => s.id)).toEqual(['b', 'c', 'd']);
    expect(result[0].points[0].x).toBe(0.5);
  });

  it('is undone by its inverse', () => {
    const list = [shape('a'), shape('b')];
    const change: Change = { before: [shape('b')], after: [shape('x')] };
    expect(applyChange(applyChange(list, change), invertChange(change)).map((s) => s.id).sort()).toEqual(['a', 'b']);
  });
});

describe('affectedConditionIds', () => {
  it('collects the partidas of the shapes before and after', () => {
    expect([...affectedConditionIds({ before: [shape('a', 'c1')], after: [shape('b', 'c2')] })].sort()).toEqual([
      'c1',
      'c2',
    ]);
  });
});

describe('history', () => {
  it('keeps at most 100 steps, dropping the oldest', () => {
    let history = EMPTY_HISTORY;
    for (let i = 0; i < HISTORY_CAP + 5; i += 1) history = recordChange(history, create(`s${i}`));
    expect(HISTORY_CAP).toBe(100);
    expect(history.undo).toHaveLength(100);
    expect(history.undo[0].after[0].id).toBe('s5');
    expect(history.undo.at(-1)?.after[0].id).toBe(`s${HISTORY_CAP + 4}`);
  });

  it('empties the redo stack on a new gesture after undoing', () => {
    let history = recordChange(recordChange(EMPTY_HISTORY, create('a')), create('b'));
    const taken = takeUndo(history);
    expect(taken?.change.after[0].id).toBe('b');
    history = pushRedo(taken!.history, taken!.change);
    expect(history.redo).toHaveLength(1);
    history = recordChange(history, create('c'));
    expect(history.redo).toHaveLength(0);
    expect(history.undo.map((c) => c.after[0].id)).toEqual(['a', 'c']);
  });

  it('undoes and redoes in order', () => {
    let history = EMPTY_HISTORY;
    for (const id of ['line', 'count', 'delete']) history = recordChange(history, create(id));
    const undone: string[] = [];
    for (let i = 0; i < 3; i += 1) {
      const taken = takeUndo(history)!;
      undone.push(taken.change.after[0].id);
      history = pushRedo(taken.history, taken.change);
    }
    expect(undone).toEqual(['delete', 'count', 'line']);
    expect(takeUndo(history)).toBeNull();

    const redone: string[] = [];
    for (let i = 0; i < 3; i += 1) {
      const taken = takeRedo(history)!;
      redone.push(taken.change.after[0].id);
      history = pushUndo(taken.history, taken.change);
    }
    expect(redone).toEqual(['line', 'count', 'delete']);
    expect(takeRedo(history)).toBeNull();
    expect(history.undo).toHaveLength(3);
  });

  it('keeps the rest of the redo stack while redoing', () => {
    let history: typeof EMPTY_HISTORY = { undo: [], redo: [create('b'), create('a')] };
    const taken = takeRedo(history)!;
    history = pushUndo(taken.history, taken.change);
    expect(history.redo.map((c) => c.after[0].id)).toEqual(['b']);
  });
});

describe('isEmptyChange', () => {
  it('is empty only with nothing before and nothing after', () => {
    expect(isEmptyChange({ before: [], after: [] })).toBe(true);
    expect(isEmptyChange(create('a'))).toBe(false);
    expect(isEmptyChange({ before: [shape('a')], after: [] })).toBe(false);
  });
});

describe('deletedIds', () => {
  it('lists the ids that were before and are not after, in order', () => {
    expect(deletedIds({ before: [shape('a'), shape('b'), shape('c')], after: [shape('b')] })).toEqual(['a', 'c']);
  });

  it('an edited shape (same id) is not deleted, and a creation deletes nothing', () => {
    expect(deletedIds({ before: [shape('a')], after: [shape('a', 'c1', 0.9)] })).toEqual([]);
    expect(deletedIds(create('a'))).toEqual([]);
    expect(deletedIds({ before: [], after: [] })).toEqual([]);
  });
});

describe('removeShapes and upsertShapes', () => {
  it('removeShapes with no ids returns the same list, and ignores ids that are not there', () => {
    const list = [shape('a'), shape('b')];
    expect(removeShapes(list, [])).toBe(list);
    expect(removeShapes(list, ['zzz']).map((s) => s.id)).toEqual(['a', 'b']);
    expect(removeShapes(list, ['a']).map((s) => s.id)).toEqual(['b']);
    expect(list.map((s) => s.id)).toEqual(['a', 'b']);
  });

  it('upsertShapes with nothing incoming returns the same list and does not mutate it', () => {
    const list = [shape('a')];
    expect(upsertShapes(list, [])).toBe(list);
    upsertShapes(list, [shape('a', 'c1', 0.7), shape('b')]);
    expect(list).toEqual([shape('a')]);
  });

  it('upsertShapes replaces in place and appends the new ones in the order they come', () => {
    const result = upsertShapes([shape('a'), shape('b')], [shape('n1'), shape('b', 'c1', 0.4), shape('n2')]);
    expect(result.map((s) => s.id)).toEqual(['a', 'b', 'n1', 'n2']);
    expect(result[1].points[0].x).toBe(0.4);
  });

  it('a history that has nothing to undo or redo gives null', () => {
    expect(takeUndo(EMPTY_HISTORY)).toBeNull();
    expect(takeRedo(EMPTY_HISTORY)).toBeNull();
  });
});
