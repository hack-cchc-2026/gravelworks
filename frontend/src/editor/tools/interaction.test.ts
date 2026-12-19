import { QueryClient } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../api/errors';
import { createMockClient, MOCK_SEED } from '../../api/mock';
import { queryKeys } from '../../api/queries';
import type { Condition, Point, TakeoffResponse } from '../../api/types';
import type { FitRect } from '../fit';
import type { Tool } from '../toolStore';
import { createShapeCommands, shapeCallsSettled } from './commands';
import { drawableShapes } from './geometry';
import { CHOOSE_PARTIDA, clickOnPlan, finishChain, keyOnPlan, OUTSIDE_SHEET, type ToolContext } from './interaction';
import { closeSheet, dismissNotice, openSheet, resetTakeoffStore, useTakeoffStore } from './takeoffStore';

const fit: FitRect = { offset: { x: 0, y: 0 }, width: 1000, height: 500 };
const pageId = MOCK_SEED.pageIds[0];

async function setup() {
  const client = createMockClient({ seed: true });
  const page = await client.getPage(pageId);
  const conditions = await client.listConditions(page.project_id);
  const queryClient = new QueryClient();
  queryClient.setQueryData(queryKeys.takeoff(pageId), await client.getTakeoff(pageId));
  const batch = vi.spyOn(client, 'shapesBatch');
  const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
  const commands = createShapeCommands({ api: client, queryClient, pageId, projectId: page.project_id });
  let n = 0;
  const takeoff = () => queryClient.getQueryData<TakeoffResponse>(queryKeys.takeoff(pageId))!;
  const kind = (k: Condition['kind']) => conditions.find((c) => c.kind === k)!;

  const ctx = (tool: Tool, condition: Condition | null): ToolContext => {
    const shapes = takeoff().shapes;
    return {
      tool,
      pageId,
      condition,
      shapes,
      drawables: drawableShapes(shapes, conditions),
      fit,
      zoom: 1,
      commands,
      newId: () => `00000000-0000-4000-8000-${String((n += 1)).padStart(12, '0')}`,
    };
  };
  const click = (tool: Tool, condition: Condition | null, point: Point, extra: { shift?: boolean; clicks?: number } = {}) =>
    clickOnPlan(ctx(tool, condition), point, { shift: extra.shift ?? false, clicks: extra.clicks ?? 1 });

  return { client, queryClient, batch, invalidate, commands, takeoff, kind, ctx, click };
}

beforeEach(() => {
  resetTakeoffStore();
  openSheet(pageId);
});

describe('line tool', () => {
  it('adds a segment per click and saves the whole chain in one call on double click', async () => {
    const { batch, takeoff, kind, click, invalidate } = await setup();
    const wall = kind('linear');
    const before = takeoff().shapes.length;

    click('line', wall, { x: 0.1, y: 0.1 });
    click('line', wall, { x: 0.3, y: 0.1 });
    click('line', wall, { x: 0.3, y: 0.4 });
    expect(useTakeoffStore.getState().chain?.points).toHaveLength(3);
    expect(batch).not.toHaveBeenCalled();

    click('line', wall, { x: 0.3, y: 0.4 }, { clicks: 2 });
    expect(useTakeoffStore.getState().chain).toBeNull();
    await shapeCallsSettled();

    expect(batch).toHaveBeenCalledTimes(1);
    const [calledPage, request] = batch.mock.calls[0];
    expect(calledPage).toBe(pageId);
    expect(request.deletes).toEqual([]);
    expect(request.upserts).toHaveLength(2);
    for (const shape of request.upserts) {
      expect(shape).toMatchObject({ type: 'line', condition_id: wall.id, page_id: pageId, meta: {} });
      expect(shape.id).toMatch(/^[0-9a-f-]{36}$/);
      expect(shape.points).toHaveLength(2);
      for (const p of shape.points) expect(p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1).toBe(true);
    }
    expect(request.upserts[1].points[0]).toEqual(request.upserts[0].points[1]);
    expect(takeoff().shapes).toHaveLength(before + 2);
    expect(useTakeoffStore.getState().history.undo).toHaveLength(1);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: queryKeys.quantities(wall.project_id) });
  });

  it('does not add a point outside the sheet and says so', async () => {
    const { kind, click } = await setup();
    click('line', kind('linear'), { x: 0.1, y: 0.1 });
    click('line', kind('linear'), { x: 1.2, y: 0.1 });
    expect(useTakeoffStore.getState().chain?.points).toHaveLength(1);
    expect(useTakeoffStore.getState().notice?.text).toBe(OUTSIDE_SHEET);
  });

  it('ignores a second click on the same spot (no segment of length zero)', async () => {
    const { kind, click } = await setup();
    click('line', kind('linear'), { x: 0.1, y: 0.1 });
    click('line', kind('linear'), { x: 0.1005, y: 0.1 });
    expect(useTakeoffStore.getState().chain?.points).toHaveLength(1);
  });

  it('saves nothing for a lone point', async () => {
    const { batch, kind, click, ctx } = await setup();
    click('line', kind('linear'), { x: 0.1, y: 0.1 });
    finishChain(ctx('line', kind('linear')));
    await shapeCallsSettled();
    expect(batch).not.toHaveBeenCalled();
  });

  it('takes back the last point with Ctrl+Z or Backspace without calling the API', async () => {
    const { batch, kind, click, ctx } = await setup();
    click('line', kind('linear'), { x: 0.1, y: 0.1 });
    click('line', kind('linear'), { x: 0.5, y: 0.1 });
    click('line', kind('linear'), { x: 0.5, y: 0.5 });
    expect(keyOnPlan(ctx('line', kind('linear')), 'undo')).toBe(true);
    expect(keyOnPlan(ctx('line', kind('linear')), 'backspace')).toBe(true);
    expect(useTakeoffStore.getState().chain?.points).toHaveLength(1);
    await shapeCallsSettled();
    expect(batch).not.toHaveBeenCalled();
  });
});

describe('count tool', () => {
  it('saves one mark per click, one call each', async () => {
    const { batch, kind, click, takeoff } = await setup();
    const lamps = kind('count');
    click('count', lamps, { x: 0.2, y: 0.2 });
    click('count', lamps, { x: 0.4, y: 0.2 });
    await shapeCallsSettled();
    expect(batch).toHaveBeenCalledTimes(2);
    expect(batch.mock.calls[0][1].upserts).toEqual([
      expect.objectContaining({ type: 'countItem', condition_id: lamps.id, points: [{ x: 0.2, y: 0.2 }] }),
    ]);
    const maxBefore = Math.max(...takeoff().shapes.slice(0, -2).map((s) => s.z_index));
    expect(batch.mock.calls[0][1].upserts[0].z_index).toBe(maxBefore + 1);
  });

  it('does not place a mark outside the sheet', async () => {
    const { batch, kind, click } = await setup();
    click('count', kind('count'), { x: -0.1, y: 0.5 });
    await shapeCallsSettled();
    expect(batch).not.toHaveBeenCalled();
    expect(useTakeoffStore.getState().notice?.text).toBe(OUTSIDE_SHEET);
  });
});

describe('select tool', () => {
  it('selects with a click, adds with Shift and deletes the selection in one call', async () => {
    const { batch, takeoff, click, ctx, kind } = await setup();
    const marks = takeoff().shapes.filter((s) => s.type === 'countItem');
    const [a, b] = marks;

    click('select', null, a.points[0]);
    expect(useTakeoffStore.getState().selection).toEqual([a.id]);
    click('select', null, b.points[0], { shift: true });
    expect(useTakeoffStore.getState().selection).toEqual([a.id, b.id]);
    click('select', null, a.points[0], { shift: true });
    expect(useTakeoffStore.getState().selection).toEqual([b.id]);
    click('select', null, a.points[0], { shift: true });

    expect(keyOnPlan(ctx('select', null), 'delete')).toBe(true);
    await shapeCallsSettled();
    expect(batch).toHaveBeenCalledTimes(1);
    expect(batch.mock.calls[0][1]).toEqual({ upserts: [], deletes: [a.id, b.id] });
    expect(takeoff().shapes.some((s) => s.id === a.id || s.id === b.id)).toBe(false);
    expect(useTakeoffStore.getState().selection).toEqual([]);
    expect(useTakeoffStore.getState().notice?.text).toBe('2 formas borradas');
    // The quantities of the count partida come from the response, not from the client.
    expect(takeoff().measurements.filter((m) => m.condition_id === kind('count').id).length).toBeGreaterThan(0);
  });

  it('clears the selection on empty space and asks for a partida once per visit to the sheet', async () => {
    const { takeoff, click } = await setup();
    const mark = takeoff().shapes.find((s) => s.type === 'countItem')!;
    click('select', null, mark.points[0]);
    click('select', null, { x: 0.01, y: 0.99 });
    expect(useTakeoffStore.getState().selection).toEqual([]);
    const notice = useTakeoffStore.getState().notice;
    expect(notice?.text).toBe(CHOOSE_PARTIDA);

    // Gone, and clicked again on empty space: not shown again on this visit.
    dismissNotice(notice!.id);
    click('select', null, { x: 0.02, y: 0.99 });
    expect(useTakeoffStore.getState().notice).toBeNull();

    // Another visit to the sheet asks again.
    closeSheet(pageId);
    openSheet(pageId);
    click('select', null, { x: 0.02, y: 0.99 });
    expect(useTakeoffStore.getState().notice?.text).toBe(CHOOSE_PARTIDA);
  });

  it('does not carry a notice to another sheet', async () => {
    const { click } = await setup();
    click('select', null, { x: 0.01, y: 0.99 });
    expect(useTakeoffStore.getState().notice).not.toBeNull();
    openSheet(MOCK_SEED.pageIds[1]);
    expect(useTakeoffStore.getState().notice).toBeNull();
  });

  it('does not ask for a partida when one is active', async () => {
    const { click, kind } = await setup();
    click('select', kind('area'), { x: 0.01, y: 0.99 });
    expect(useTakeoffStore.getState().notice).toBeNull();
  });
});

describe('undo and redo', () => {
  it('undoes a line, a count and a deletion in three calls, and redoes them in order', async () => {
    const { batch, takeoff, click, ctx, kind, commands } = await setup();
    const original = takeoff().shapes.map((s) => s.id).sort();

    click('line', kind('linear'), { x: 0.1, y: 0.1 });
    click('line', kind('linear'), { x: 0.2, y: 0.1 }, { clicks: 1 });
    click('line', kind('linear'), { x: 0.2, y: 0.1 }, { clicks: 2 });
    await shapeCallsSettled();
    click('count', kind('count'), { x: 0.5, y: 0.5 });
    await shapeCallsSettled();
    const line = takeoff().shapes.find((s) => s.type === 'line' && s.points[0].x === 0.1)!;
    click('select', null, { x: 0.15, y: 0.1 });
    expect(useTakeoffStore.getState().selection).toEqual([line.id]);
    keyOnPlan(ctx('select', null), 'delete');
    await shapeCallsSettled();
    expect(batch).toHaveBeenCalledTimes(3);
    const after = takeoff().shapes.map((s) => s.id).sort();

    for (let i = 0; i < 3; i += 1) {
      await commands.undo();
      await shapeCallsSettled();
    }
    expect(batch).toHaveBeenCalledTimes(6);
    // Undoing the deletion upserts the line with its same id.
    expect(batch.mock.calls[3][1]).toEqual({ upserts: [expect.objectContaining({ id: line.id })], deletes: [] });
    expect(takeoff().shapes.map((s) => s.id).sort()).toEqual(original);

    for (let i = 0; i < 3; i += 1) {
      await commands.redo();
      await shapeCallsSettled();
    }
    expect(batch).toHaveBeenCalledTimes(9);
    expect(takeoff().shapes.map((s) => s.id).sort()).toEqual(after);
    expect(useTakeoffStore.getState().history).toMatchObject({ redo: [] });
    expect(useTakeoffStore.getState().history.undo).toHaveLength(3);
  });

  it('reverts a failed gesture, keeps it out of the history and shows the message of the code', async () => {
    const { batch, takeoff, click, kind } = await setup();
    batch.mockRejectedValueOnce(new ApiError(422, 'invalid_shape', 'raw server text'));
    const before = takeoff().shapes.length;
    click('count', kind('count'), { x: 0.5, y: 0.5 });
    expect(takeoff().shapes).toHaveLength(before + 1); // drawn at once
    await shapeCallsSettled();
    expect(takeoff().shapes).toHaveLength(before);
    expect(useTakeoffStore.getState().history.undo).toHaveLength(0);
    expect(useTakeoffStore.getState().notice).toMatchObject({ text: 'Esa forma no es válida.', tone: 'error' });
  });

  it('«Deshacer» of a delete that failed does not undo the gesture before it', async () => {
    const { batch, click, kind, ctx, takeoff } = await setup();
    click('count', kind('count'), { x: 0.5, y: 0.5 });
    await shapeCallsSettled();
    const created = useTakeoffStore.getState().history.undo[0];
    const mark = created.after[0];

    click('select', null, mark.points[0]);
    batch.mockRejectedValueOnce(new ApiError(422, 'invalid_shape', 'raw server text'));
    keyOnPlan(ctx('select', null), 'delete');
    const action = useTakeoffStore.getState().notice?.action;
    expect(action?.label).toBe('Deshacer');
    action?.run();
    await shapeCallsSettled();
    await shapeCallsSettled();

    expect(batch).toHaveBeenCalledTimes(2); // the count and the failed delete; no undo
    expect(useTakeoffStore.getState().history.undo).toEqual([created]);
    expect(takeoff().shapes.some((s) => s.id === mark.id)).toBe(true);
  });

  it('closes the «Deshacer» of a delete once the delete is no longer the last step', async () => {
    const { click, kind, ctx } = await setup();
    click('count', kind('count'), { x: 0.5, y: 0.5 });
    await shapeCallsSettled();
    const mark = useTakeoffStore.getState().history.undo[0].after[0];

    click('select', null, mark.points[0]);
    keyOnPlan(ctx('select', null), 'delete');
    await shapeCallsSettled();
    expect(useTakeoffStore.getState().notice).toMatchObject({ text: 'Forma borrada', action: { label: 'Deshacer' } });

    click('count', kind('count'), { x: 0.3, y: 0.3 });
    await shapeCallsSettled();
    expect(useTakeoffStore.getState().notice?.action).toBeUndefined();
  });

  it('gives an undo that did not reach the server back to the undo stack', async () => {
    const { batch, click, kind, commands, takeoff } = await setup();
    click('count', kind('count'), { x: 0.5, y: 0.5 });
    await shapeCallsSettled();
    const created = useTakeoffStore.getState().history.undo[0];

    batch.mockRejectedValueOnce(new ApiError(0, 'network_error', 'offline'));
    await commands.undo();
    await shapeCallsSettled();
    expect(useTakeoffStore.getState().history.undo).toEqual([created]);
    expect(useTakeoffStore.getState().history.redo).toEqual([]);
    expect(takeoff().shapes.some((s) => s.id === created.after[0].id)).toBe(true);

    batch.mockRejectedValueOnce(new ApiError(503, 'unavailable', 'down'));
    await commands.undo();
    await shapeCallsSettled();
    expect(useTakeoffStore.getState().history.undo).toEqual([created]);

    // It can be undone once the server answers.
    await commands.undo();
    await shapeCallsSettled();
    expect(useTakeoffStore.getState().history).toEqual({ undo: [], redo: [created] });
  });

  it('drops an undo or redo step the server refuses', async () => {
    const { batch, click, kind, commands } = await setup();
    click('count', kind('count'), { x: 0.5, y: 0.5 });
    click('count', kind('count'), { x: 0.6, y: 0.5 });
    await shapeCallsSettled();

    batch.mockRejectedValueOnce(new ApiError(422, 'invalid_shape', 'no'));
    await commands.undo();
    await shapeCallsSettled();
    expect(useTakeoffStore.getState().history.undo).toHaveLength(1);
    expect(useTakeoffStore.getState().history.redo).toHaveLength(0);

    await commands.undo();
    await shapeCallsSettled();
    expect(useTakeoffStore.getState().history.redo).toHaveLength(1);
    batch.mockRejectedValueOnce(new ApiError(404, 'not_found', 'gone'));
    await commands.redo();
    await shapeCallsSettled();
    expect(useTakeoffStore.getState().history).toEqual({ undo: [], redo: [] });
  });

  it('gives a redo that did not reach the server back to the redo stack', async () => {
    const { batch, click, kind, commands } = await setup();
    click('count', kind('count'), { x: 0.5, y: 0.5 });
    await shapeCallsSettled();
    await commands.undo();
    await shapeCallsSettled();
    const step = useTakeoffStore.getState().history.redo[0];
    batch.mockRejectedValueOnce(new ApiError(0, 'network_error', 'offline'));
    await commands.redo();
    await shapeCallsSettled();
    expect(useTakeoffStore.getState().history).toEqual({ undo: [], redo: [step] });
  });

  it('asks for the takeoff again after a failed call', async () => {
    const { batch, click, kind, invalidate } = await setup();
    batch.mockRejectedValueOnce(new ApiError(0, 'network_error', 'offline'));
    click('count', kind('count'), { x: 0.5, y: 0.5 });
    await shapeCallsSettled();
    expect(invalidate).toHaveBeenCalledWith({ queryKey: queryKeys.takeoff(pageId) });
  });

  it('sends the calls one after the other, in the order of the gestures', async () => {
    const { batch, click, kind } = await setup();
    let releaseFirst: () => void = () => {};
    const arrived: string[] = [];
    batch.mockImplementationOnce(async (_id, request) => {
      await new Promise<void>((resolve) => {
        releaseFirst = resolve;
      });
      arrived.push(request.upserts[0].id);
      return { shapes: request.upserts, measurements: [] };
    });
    batch.mockImplementationOnce(async (_id, request) => {
      arrived.push(request.upserts[0].id);
      return { shapes: request.upserts, measurements: [] };
    });

    click('count', kind('count'), { x: 0.5, y: 0.5 });
    click('count', kind('count'), { x: 0.6, y: 0.5 });
    await Promise.resolve();
    await Promise.resolve();
    expect(batch).toHaveBeenCalledTimes(1); // the second waits for the first
    releaseFirst();
    await shapeCallsSettled();
    expect(batch).toHaveBeenCalledTimes(2);
    const [first, second] = batch.mock.calls.map(([, request]) => request.upserts[0]);
    expect(first.points[0].x).toBe(0.5);
    expect(second.points[0].x).toBe(0.6);
    expect(arrived).toEqual([first.id, second.id]);
  });

  it('keeps no history from another sheet', async () => {
    const { click, kind } = await setup();
    click('count', kind('count'), { x: 0.5, y: 0.5 });
    await shapeCallsSettled();
    expect(useTakeoffStore.getState().history.undo).toHaveLength(1);
    openSheet(MOCK_SEED.pageIds[1]);
    expect(useTakeoffStore.getState().history.undo).toHaveLength(0);
  });
});
