import { QueryClient } from '@tanstack/react-query';
import { act, fireEvent, renderHook } from '@testing-library/react';
import { useRef } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createMockClient, MOCK_SEED } from '../../../api/mock';
import { queryKeys } from '../../../api/queries';
import type { Condition, Shape, TakeoffResponse } from '../../../api/types';
import { resetConditionsStore, useConditionsStore } from '../../../conditions/store';
import { useToolStore } from '../../toolStore';
import { useViewerKeys } from '../../useViewerKeys';
import { armToolFor } from '../arming';
import { useBackoutUpkeep, useFinishChainOnLeave, useSelectionUpkeep } from '../behaviour';
import { createShapeCommands, shapeCallsSettled } from '../commands';
import type { ToolContext } from '../interaction';
import { openSheet, resetTakeoffStore, setOutline, setSelection, useTakeoffStore } from '../takeoffStore';
import { startBackout } from './areaTool';

const pageId = MOCK_SEED.pageIds[0];

async function setup() {
  const client = createMockClient({ seed: true });
  const page = await client.getPage(pageId);
  const conditions = await client.listConditions(page.project_id);
  const queryClient = new QueryClient();
  queryClient.setQueryData(queryKeys.takeoff(pageId), await client.getTakeoff(pageId));
  const batch = vi.spyOn(client, 'shapesBatch');
  const commands = createShapeCommands({ api: client, queryClient, pageId, projectId: page.project_id });
  const slab = conditions.find((c) => c.kind === 'area') as Condition;
  const shapes = () => queryClient.getQueryData<TakeoffResponse>(queryKeys.takeoff(pageId))!.shapes;
  const ctx = (): ToolContext => ({
    tool: useToolStore.getState().tool,
    pageId,
    condition: slab,
    shapes: shapes(),
    drawables: [],
    fit: { offset: { x: 0, y: 0 }, width: 1000, height: 500 },
    zoom: 1,
    commands,
  });
  return { batch, slab, shapes, ctx };
}

const points = [
  { x: 0.8, y: 0.1 },
  { x: 0.9, y: 0.1 },
  { x: 0.9, y: 0.3 },
];

beforeEach(() => {
  resetTakeoffStore();
  resetConditionsStore();
  openSheet(pageId);
  useToolStore.setState({ tool: 'select' });
});

describe('an outline being drawn', () => {
  it('Esc in the middle of an area discards it without saving', async () => {
    const { batch, slab, ctx } = await setup();
    renderHook(() => {
      useViewerKeys();
      const latest = useRef(ctx());
      latest.current = ctx();
      useFinishChainOnLeave(latest);
    });
    act(() => {
      useConditionsStore.getState().setActiveCondition(slab.id);
      armToolFor(slab);
      setOutline({ kind: 'area', conditionId: slab.id, points });
    });
    expect(useToolStore.getState().tool).toBe('area');

    act(() => {
      fireEvent.keyDown(window, { key: 'Escape' });
    });
    expect(useToolStore.getState().tool).toBe('select');
    expect(useTakeoffStore.getState().outline).toBeNull();
    await shapeCallsSettled();
    expect(batch).not.toHaveBeenCalled();
  });
});

describe('useBackoutUpkeep', () => {
  it('goes back to Seleccionar when the area of the hole is gone, and forgets it once left', async () => {
    const { shapes } = await setup();
    const area = shapes().find((s) => s.type === 'polygon') as Shape;
    const { rerender } = renderHook(({ list }) => useBackoutUpkeep(list), { initialProps: { list: shapes() } });
    act(() => startBackout(area));
    expect(useToolStore.getState().tool).toBe('backout');

    rerender({ list: shapes().filter((s) => s.id !== area.id) });
    expect(useToolStore.getState().tool).toBe('select');
    expect(useTakeoffStore.getState().backoutParentId).toBeNull();
  });
});

describe('useSelectionUpkeep', () => {
  it('another tool empties the selection, and coming back to Seleccionar leaves it empty', async () => {
    const { shapes } = await setup();
    const area = shapes().find((s) => s.type === 'polygon') as Shape;
    renderHook(() => useSelectionUpkeep(shapes()));
    act(() => setSelection([area.id]));
    expect(useTakeoffStore.getState().selection).toEqual([area.id]);

    act(() => useToolStore.getState().setTool('line'));
    expect(useTakeoffStore.getState().selection).toEqual([]);
    act(() => useToolStore.getState().setTool('select'));
    expect(useTakeoffStore.getState().selection).toEqual([]);

    act(() => setSelection([area.id]));
    act(() => useToolStore.getState().setTool('pan'));
    act(() => useToolStore.getState().setTool('select'));
    expect(useTakeoffStore.getState().selection).toEqual([]);
  });
});
