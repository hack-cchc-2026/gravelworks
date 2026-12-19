import { QueryClient } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createMockClient, MOCK_SEED } from '../../../api/mock';
import { queryKeys } from '../../../api/queries';
import type { Condition, Point, Shape, TakeoffResponse } from '../../../api/types';
import type { FitRect } from '../../fit';
import { useToolStore, type Tool } from '../../toolStore';
import { createShapeCommands, shapeCallsSettled } from '../commands';
import { drawableShapes } from '../geometry';
import { clickOnPlan, keyOnPlan, OUTSIDE_SHEET, type ToolContext } from '../interaction';
import { canRedo, canUndo, openSheet, resetTakeoffStore, setSelection, useTakeoffStore } from '../takeoffStore';
import {
  AREA_TOO_FEW,
  contextMenuOnPlan,
  HOLE_HINT,
  HOLE_OUTSIDE,
  HOLE_OVERLAP,
  NO_MENU_WHILE_DRAWING,
  SELF_CROSSING,
  startBackout,
} from './areaTool';

const fit: FitRect = { offset: { x: 0, y: 0 }, width: 1000, height: 500 };
const pageId = MOCK_SEED.pageIds[0];

async function setup() {
  const client = createMockClient({ seed: true });
  const page = await client.getPage(pageId);
  const conditions = await client.listConditions(page.project_id);
  const queryClient = new QueryClient();
  queryClient.setQueryData(queryKeys.takeoff(pageId), await client.getTakeoff(pageId));
  const batch = vi.spyOn(client, 'shapesBatch');
  const commands = createShapeCommands({ api: client, queryClient, pageId, projectId: page.project_id });
  let n = 0;
  const takeoff = () => queryClient.getQueryData<TakeoffResponse>(queryKeys.takeoff(pageId))!;
  const kind = (k: Condition['kind']) => conditions.find((c) => c.kind === k)!;
  const slab = kind('area');
  /** The seeded Radier: an L whose corner x > 0.583, y > 0.5 is outside, with one hole. */
  const radier = () => takeoff().shapes.find((s) => s.type === 'polygon')!;

  const ctx = (tool: Tool, condition: Condition | null = slab): ToolContext => {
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
  const click = (tool: Tool, point: Point, clicks = 1) => clickOnPlan(ctx(tool), point, { shift: false, clicks });
  const outline = () => useTakeoffStore.getState().outline;
  const notice = () => useTakeoffStore.getState().notice?.text;

  return { batch, takeoff, slab, radier, ctx, click, outline, notice };
}

beforeEach(() => {
  resetTakeoffStore();
  useToolStore.getState().setTool('select');
  openSheet(pageId);
});

const square = [
  { x: 0.8, y: 0.1 },
  { x: 0.9, y: 0.1 },
  { x: 0.9, y: 0.3 },
  { x: 0.8, y: 0.3 },
];

describe('area tool', () => {
  it('closes with a click less than 5 px from the first point and saves one polygon without holes', async () => {
    const { batch, slab, click, outline, takeoff } = await setup();
    const before = takeoff().shapes.length;
    for (const point of square) click('area', point);
    expect(outline()?.points).toHaveLength(4);
    expect(batch).not.toHaveBeenCalled();

    click('area', { x: 0.8 + 3 / 1000, y: 0.1 });
    expect(outline()).toBeNull();
    await shapeCallsSettled();

    expect(batch).toHaveBeenCalledTimes(1);
    const request = batch.mock.calls[0][1];
    expect(request.deletes).toEqual([]);
    expect(request.upserts).toEqual([
      expect.objectContaining({ type: 'polygon', condition_id: slab.id, page_id: pageId, points: square, meta: { backouts: [] } }),
    ]);
    expect(takeoff().shapes).toHaveLength(before + 1);
    expect(useTakeoffStore.getState().history.undo).toHaveLength(1);
  });

  it('closes with a double click: the first click adds the last point, the second closes', async () => {
    const { batch, click, outline } = await setup();
    click('area', square[0]);
    click('area', square[1]);
    click('area', square[2]);
    click('area', square[2], 2);
    expect(outline()).toBeNull();
    await shapeCallsSettled();
    expect(batch.mock.calls[0][1].upserts[0].points).toEqual(square.slice(0, 3));
  });

  it('the second click of a double click on the first point does not start a new area', async () => {
    const { batch, click, outline } = await setup();
    for (const point of square) click('area', point);
    click('area', square[0]);
    click('area', square[0], 2);
    expect(outline()).toBeNull();
    await shapeCallsSettled();
    expect(batch).toHaveBeenCalledTimes(1);
  });

  it('needs 3 points to close, and keeps what was drawn', async () => {
    const { batch, click, outline, notice } = await setup();
    click('area', square[0]);
    click('area', square[1]);
    click('area', square[1], 2);
    expect(notice()).toBe(AREA_TOO_FEW);
    expect(outline()?.points).toHaveLength(2);
    await shapeCallsSettled();
    expect(batch).not.toHaveBeenCalled();
  });

  it('rejects a point whose edge crosses the outline, with a notice', async () => {
    const { click, outline, notice } = await setup();
    click('area', { x: 0.1, y: 0.1 });
    click('area', { x: 0.5, y: 0.1 });
    click('area', { x: 0.1, y: 0.5 });
    click('area', { x: 0.5, y: 0.5 }); // still simple: a Z
    click('area', { x: 0.3, y: 0.05 }); // back across the first edges
    expect(notice()).toBe(SELF_CROSSING);
    expect(outline()?.points).toHaveLength(4);
  });

  it('does not close an outline whose closing edge would cross it', async () => {
    const { batch, click, outline, notice } = await setup();
    // A Z: closing from the last point to the first crosses the middle edge.
    click('area', { x: 0.1, y: 0.1 });
    click('area', { x: 0.5, y: 0.1 });
    click('area', { x: 0.1, y: 0.5 });
    click('area', { x: 0.5, y: 0.5 });
    click('area', { x: 0.5, y: 0.5 }, 2);
    expect(notice()).toBe(SELF_CROSSING);
    expect(outline()?.points).toHaveLength(4);
    await shapeCallsSettled();
    expect(batch).not.toHaveBeenCalled();
  });

  it('does not add a point outside the sheet', async () => {
    const { click, outline, notice } = await setup();
    click('area', { x: 0.1, y: 0.1 });
    click('area', { x: 1.2, y: 0.1 });
    expect(outline()?.points).toHaveLength(1);
    expect(notice()).toBe(OUTSIDE_SHEET);
  });

  it('takes back points with Backspace; undo is a point while drawing and redo waits', async () => {
    const { click, ctx, outline } = await setup();
    click('area', square[0]);
    click('area', square[1]);
    expect(canUndo(useTakeoffStore.getState(), pageId)).toBe(true);
    expect(keyOnPlan(ctx('area'), 'backspace')).toBe(true);
    expect(outline()?.points).toHaveLength(1);
    expect(keyOnPlan(ctx('area'), 'undo')).toBe(true);
    expect(outline()).toBeNull();
  });

  it('undo removes the saved area and redo puts it back, one call each', async () => {
    const { batch, click, ctx, takeoff } = await setup();
    const before = takeoff().shapes.length;
    for (const point of square) click('area', point);
    click('area', square[0]);
    await shapeCallsSettled();
    const id = batch.mock.calls[0][1].upserts[0].id;

    keyOnPlan(ctx('area'), 'undo');
    await shapeCallsSettled();
    expect(batch.mock.calls[1][1]).toEqual({ upserts: [], deletes: [id] });
    expect(takeoff().shapes).toHaveLength(before);
    expect(canRedo(useTakeoffStore.getState(), pageId)).toBe(true);

    keyOnPlan(ctx('area'), 'redo');
    await shapeCallsSettled();
    expect(batch.mock.calls[2][1].upserts[0]).toMatchObject({ id, type: 'polygon' });
    expect(takeoff().shapes).toHaveLength(before + 1);
  });
});

describe('hole tool', () => {
  const hole = [
    { x: 0.4, y: 0.3 },
    { x: 0.5, y: 0.3 },
    { x: 0.5, y: 0.4 },
  ];

  async function holeSetup() {
    const s = await setup();
    startBackout(s.radier());
    return s;
  }

  it('starts from the area, says how, and saves the hole as one upsert of the area', async () => {
    const { batch, click, radier, notice } = await holeSetup();
    expect(useToolStore.getState().tool).toBe('backout');
    expect(notice()).toBe(HOLE_HINT);
    const area = radier();
    const holesBefore = area.meta.backouts?.length ?? 0;

    for (const point of hole) click('backout', point);
    click('backout', hole[0]);
    await shapeCallsSettled();

    expect(batch).toHaveBeenCalledTimes(1);
    const request = batch.mock.calls[0][1];
    expect(request.deletes).toEqual([]);
    expect(request.upserts).toHaveLength(1);
    expect(request.upserts[0]).toMatchObject({ id: area.id, points: area.points });
    expect(request.upserts[0].meta.backouts).toHaveLength(holesBefore + 1);
    expect(request.upserts[0].meta.backouts?.at(-1)).toEqual(hole);
    expect(radier().meta.backouts).toHaveLength(holesBefore + 1);
    // Back to Seleccionar with the area selected.
    expect(useToolStore.getState().tool).toBe('select');
    expect(useTakeoffStore.getState().selection).toEqual([area.id]);
  });

  it('rejects a point outside the area, or in its notch, with a notice', async () => {
    const { click, outline, notice } = await holeSetup();
    click('backout', { x: 0.7, y: 0.7 }); // the notch of the L
    expect(notice()).toBe(HOLE_OUTSIDE);
    expect(outline()).toBeNull();
    click('backout', { x: 0.05, y: 0.05 });
    expect(outline()).toBeNull();
  });

  it('rejects an edge that leaves the area even when both ends are inside', async () => {
    const { click, outline, notice } = await holeSetup();
    click('backout', { x: 0.7, y: 0.45 });
    click('backout', { x: 0.5, y: 0.7 }); // crosses the notch corner
    expect(notice()).toBe(HOLE_OUTSIDE);
    expect(outline()?.points).toHaveLength(1);
  });

  it('says so when the hole meets the other hole: a point in it, or drawn around it', async () => {
    const { batch, click, outline, notice } = await holeSetup();
    // The seeded hole of the Radier spans x 0.21 to 0.33, y 0.52 to 0.67.
    click('backout', { x: 0.27, y: 0.6 });
    expect(notice()).toBe(HOLE_OVERLAP);
    expect(outline()).toBeNull();

    const around = [
      { x: 0.19, y: 0.5 },
      { x: 0.35, y: 0.5 },
      { x: 0.35, y: 0.7 },
      { x: 0.19, y: 0.7 },
    ];
    for (const point of around) click('backout', point);
    expect(outline()?.points).toHaveLength(4);
    click('backout', around[0]);
    expect(notice()).toBe(HOLE_OVERLAP);
    expect(outline()?.points).toHaveLength(4);
    await shapeCallsSettled();
    expect(batch).not.toHaveBeenCalled();
  });

  it('undo takes the hole away and redo adds it again', async () => {
    const { batch, click, ctx, radier } = await holeSetup();
    const before = radier().meta.backouts?.length ?? 0;
    for (const point of hole) click('backout', point);
    click('backout', hole[2], 2);
    await shapeCallsSettled();
    expect(radier().meta.backouts).toHaveLength(before + 1);

    keyOnPlan(ctx('select'), 'undo');
    await shapeCallsSettled();
    expect(radier().meta.backouts).toHaveLength(before);
    expect(batch.mock.calls[1][1].deletes).toEqual([]);

    keyOnPlan(ctx('select'), 'redo');
    await shapeCallsSettled();
    expect(radier().meta.backouts).toHaveLength(before + 1);
  });

  it('H with one area selected turns the hole tool on, and H again goes back', async () => {
    const { ctx, radier } = await setup();
    expect(keyOnPlan(ctx('select'), 'hole')).toBe(false);
    setSelection([radier().id]);
    expect(keyOnPlan(ctx('select'), 'hole')).toBe(true);
    expect(useToolStore.getState().tool).toBe('backout');
    expect(useTakeoffStore.getState().backoutParentId).toBe(radier().id);
    expect(keyOnPlan(ctx('backout'), 'hole')).toBe(true);
    expect(useToolStore.getState().tool).toBe('select');
    expect(useTakeoffStore.getState().selection).toEqual([radier().id]);
  });

  it('H does nothing with a line selected', async () => {
    const { ctx, takeoff } = await setup();
    const line = takeoff().shapes.find((s: Shape) => s.type === 'line')!;
    setSelection([line.id]);
    expect(keyOnPlan(ctx('select'), 'hole')).toBe(false);
    expect(useToolStore.getState().tool).toBe('select');
  });
});

describe('menu of an area', () => {
  it('opens over an area, selecting it and going to Seleccionar', async () => {
    const { ctx, radier } = await setup();
    useToolStore.getState().setTool('area');
    const used = contextMenuOnPlan(ctx('area'), { x: 0.45, y: 0.3 }, { clientX: 200, clientY: 120 });
    expect(used).toBe(true);
    expect(useToolStore.getState().tool).toBe('select');
    expect(useTakeoffStore.getState().selection).toEqual([radier().id]);
    expect(useTakeoffStore.getState().areaMenu).toEqual({ shapeId: radier().id, clientX: 200, clientY: 120 });
  });

  it('leaves the browser menu elsewhere, and does not open while drawing', async () => {
    const { ctx, click, notice } = await setup();
    expect(contextMenuOnPlan(ctx('select'), { x: 0.9, y: 0.9 }, { clientX: 0, clientY: 0 })).toBe(false);
    click('area', square[0]);
    expect(contextMenuOnPlan(ctx('area'), { x: 0.45, y: 0.3 }, { clientX: 0, clientY: 0 })).toBe(true);
    expect(notice()).toBe(NO_MENU_WHILE_DRAWING);
    expect(useTakeoffStore.getState().areaMenu).toBeNull();
  });
});
