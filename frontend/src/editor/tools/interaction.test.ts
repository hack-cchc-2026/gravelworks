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
import { openSheet, resetTakeoffStore, useTakeoffStore } from './takeoffStore';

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

  it('clears the selection on empty space and asks for a partida, once while it shows', async () => {
    const { takeoff, click } = await setup();
    const mark = takeoff().shapes.find((s) => s.type === 'countItem')!;
    click('select', null, mark.points[0]);
    click('select', null, { x: 0.01, y: 0.99 });
    expect(useTakeoffStore.getState().selection).toEqual([]);
    const notice = useTakeoffStore.getState().notice;
    expect(notice?.text).toBe(CHOOSE_PARTIDA);
    click('select', null, { x: 0.02, y: 0.99 });
    expect(useTakeoffStore.getState().notice?.id).toBe(notice?.id);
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

  it('keeps no history from another sheet', async () => {
    const { click, kind } = await setup();
    click('count', kind('count'), { x: 0.5, y: 0.5 });
    await shapeCallsSettled();
    expect(useTakeoffStore.getState().history.undo).toHaveLength(1);
    openSheet(MOCK_SEED.pageIds[1]);
    expect(useTakeoffStore.getState().history.undo).toHaveLength(0);
  });
});
