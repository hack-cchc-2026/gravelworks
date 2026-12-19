import { QueryClient } from '@tanstack/react-query';
import { act, fireEvent, render, renderHook } from '@testing-library/react';
import { useRef } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMockClient, MOCK_SEED } from '../../api/mock';
import { queryKeys } from '../../api/queries';
import type { Condition, TakeoffResponse } from '../../api/types';
import { resetConditionsStore, useConditionsStore } from '../../conditions/store';
import { useScaleStore } from '../scale/store';
import { useToolStore } from '../toolStore';
import { armToolFor } from './arming';
import { useFinishChainOnLeave, usePlanShortcuts, useSheetSession } from './behaviour';
import { createShapeCommands, shapeCallsSettled } from './commands';
import type { ToolContext } from './interaction';
import { openSheet, resetTakeoffStore, setChain, useTakeoffStore } from './takeoffStore';

const pageId = MOCK_SEED.pageIds[0];

async function setup() {
  const client = createMockClient({ seed: true });
  const page = await client.getPage(pageId);
  const conditions = await client.listConditions(page.project_id);
  const queryClient = new QueryClient();
  queryClient.setQueryData(queryKeys.takeoff(pageId), await client.getTakeoff(pageId));
  const batch = vi.spyOn(client, 'shapesBatch');
  const commands = createShapeCommands({ api: client, queryClient, pageId, projectId: page.project_id });
  const undo = vi.spyOn(commands, 'undo');
  const wall = conditions.find((c) => c.kind === 'linear') as Condition;
  const ctx = (): ToolContext => ({
    tool: useToolStore.getState().tool,
    pageId,
    condition: wall,
    shapes: queryClient.getQueryData<TakeoffResponse>(queryKeys.takeoff(pageId))!.shapes,
    drawables: [],
    fit: { offset: { x: 0, y: 0 }, width: 1000, height: 500 },
    zoom: 1,
    commands,
  });
  return { batch, undo, wall, ctx };
}

/** Arms Línea for `wall` and opens a chain of two segments. */
function openChain(wall: Condition) {
  act(() => {
    useConditionsStore.getState().setActiveCondition(wall.id);
    armToolFor(wall);
    setChain({
      conditionId: wall.id,
      points: [
        { x: 0.1, y: 0.1 },
        { x: 0.2, y: 0.1 },
        { x: 0.2, y: 0.2 },
      ],
    });
  });
}

beforeEach(() => {
  resetTakeoffStore();
  resetConditionsStore();
  openSheet(pageId);
  useToolStore.setState({ tool: 'select' });
  useScaleStore.getState().close();
});

afterEach(() => {
  document.body.innerHTML = '';
});

describe('useFinishChainOnLeave', () => {
  function mount(ctx: () => ToolContext) {
    return renderHook(() => {
      const latest = useRef<ToolContext>(ctx());
      latest.current = ctx();
      useFinishChainOnLeave(latest);
    });
  }

  it('saves the open line in one call when «Calibrar» takes the tool', async () => {
    const { batch, wall, ctx } = await setup();
    mount(ctx);
    openChain(wall);
    act(() => useScaleStore.getState().setTab('calibrate'));
    expect(useToolStore.getState().tool).toBe('calibrate');
    await shapeCallsSettled();
    expect(useTakeoffStore.getState().chain).toBeNull();
    expect(batch).toHaveBeenCalledTimes(1);
    expect(batch.mock.calls[0][1].upserts).toHaveLength(2);
  });

  it('leaves the drawing tool and saves the open line when the scale popover opens', async () => {
    const { batch, wall, ctx } = await setup();
    mount(ctx);
    openChain(wall);
    act(() => useScaleStore.getState().openPopover());
    expect(useToolStore.getState().tool).toBe('select');
    await shapeCallsSettled();
    expect(useTakeoffStore.getState().chain).toBeNull();
    expect(batch).toHaveBeenCalledTimes(1);
  });
});

describe('usePlanShortcuts', () => {
  function Shortcuts({ ctx }: { ctx: () => ToolContext }) {
    const latest = useRef<ToolContext>(ctx());
    latest.current = ctx();
    usePlanShortcuts(latest);
    return <input aria-label="nombre" />;
  }

  it('undoes with Ctrl+Z on the page but not inside a field', async () => {
    const { undo, ctx } = await setup();
    const view = render(<Shortcuts ctx={ctx} />);
    const field = view.getByRole('textbox', { name: 'nombre' });

    expect(fireEvent.keyDown(field, { key: 'z', ctrlKey: true })).toBe(true);
    expect(undo).not.toHaveBeenCalled();

    const notPrevented = fireEvent.keyDown(document.body, { key: 'z', ctrlKey: true });
    expect(undo).toHaveBeenCalledTimes(1);
    expect(notPrevented).toBe(false);
  });

  it('ignores the keys inside a confirmation dialog', async () => {
    const { undo, ctx } = await setup();
    render(
      <>
        <Shortcuts ctx={ctx} />
        <div role="alertdialog">
          <button type="button">Eliminar</button>
        </div>
      </>,
    );
    fireEvent.keyDown(document.querySelector('[role="alertdialog"] button')!, { key: 'z', ctrlKey: true });
    expect(undo).not.toHaveBeenCalled();
  });
});

describe('useSheetSession', () => {
  it('drops the open line and the notice when the sheet closes', async () => {
    const { wall } = await setup();
    resetTakeoffStore();
    const view = renderHook(() => useSheetSession(pageId));
    openChain(wall);
    expect(useTakeoffStore.getState().pageId).toBe(pageId);
    view.unmount();
    expect(useTakeoffStore.getState().chain).toBeNull();
    expect(useTakeoffStore.getState().pageId).toBeNull();
  });
});
