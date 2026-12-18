import { act, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useToolStore } from '../toolStore';
import { PlanViewContext, type PlanPointerHandlers, type PlanView } from '../viewContext';
import { CalibrationLayer } from './CalibrationLayer';
import { resetScaleStore, useScaleStore } from './store';

// jsdom has no canvas: the Konva nodes become plain elements that show their props.
vi.mock('react-konva', () => ({
  Group: ({ children }: { children?: ReactNode }) => <div data-testid="group">{children}</div>,
  Line: ({ points, dash }: { points: number[]; dash?: number[] }) => (
    <div data-testid="line" data-points={points.join(',')} data-dash={dash?.join(',')} />
  ),
  Circle: ({ x, y }: { x: number; y: number }) => <div data-testid="handle" data-at={`${x},${y}`} />,
}));

/** A plan of 720 × 480 fitted pixels whose pointer the test drives. */
function fakeView() {
  const handlers = new Set<PlanPointerHandlers>();
  const view: PlanView = {
    fit: { offset: { x: 0, y: 0 }, width: 720, height: 480 },
    zoom: 2,
    clientToPlan: () => ({ x: 0, y: 0 }),
    planToClient: () => ({ x: 0, y: 0 }),
    subscribePointer: (h) => {
      handlers.add(h);
      return () => handlers.delete(h);
    },
  } as PlanView;
  const click = (x: number, y: number) =>
    act(() => handlers.forEach((h) => h.onClick?.({ x, y }, new MouseEvent('click'))));
  const move = (x: number, y: number) =>
    act(() => handlers.forEach((h) => h.onMove?.({ x, y }, new MouseEvent('pointermove') as PointerEvent)));
  return { view, handlers, click, move };
}

function renderLayer() {
  const plan = fakeView();
  render(
    <PlanViewContext.Provider value={plan.view}>
      <CalibrationLayer />
    </PlanViewContext.Provider>,
  );
  return plan;
}

const line = () => screen.queryByTestId('line');

beforeEach(() => {
  resetScaleStore();
  useToolStore.getState().setTool('select');
});

describe('CalibrationLayer', () => {
  it('does not listen to the plan unless the Calibrar tab is open', () => {
    const { handlers } = renderLayer();
    expect(handlers.size).toBe(0);
    act(() => useScaleStore.getState().openPopover());
    expect(handlers.size).toBe(0);
    act(() => useScaleStore.getState().setTab('calibrate'));
    expect(handlers.size).toBe(1);
    act(() => useToolStore.getState().setTool('pan'));
    expect(handlers.size).toBe(0);
  });

  it('puts the clicks in the store and draws a preview line that follows the pointer', () => {
    const { click, move } = renderLayer();
    act(() => {
      useScaleStore.getState().openPopover();
      useScaleStore.getState().setTab('calibrate');
    });

    click(0.25, 0.5);
    expect(useScaleStore.getState().points).toEqual([{ x: 0.25, y: 0.5 }]);
    expect(screen.getAllByTestId('handle').map((h) => h.dataset.at)).toEqual(['180,240']);
    expect(line()).toBeNull();

    move(0.5, 0.5);
    expect(line()).toHaveAttribute('data-points', '180,240,360,240');
    move(0.75, 0.25);
    expect(line()).toHaveAttribute('data-points', '180,240,540,120');
    // The dash is in screen pixels: it does not shrink with the zoom.
    expect(line()).toHaveAttribute('data-dash', '8,6');

    click(0.5, 0.75);
    expect(useScaleStore.getState().points).toEqual([
      { x: 0.25, y: 0.5 },
      { x: 0.5, y: 0.75 },
    ]);
    // With two points the line is fixed: moving does not change it.
    move(0.1, 0.1);
    expect(line()).toHaveAttribute('data-points', '180,240,360,360');
    expect(screen.getAllByTestId('handle')).toHaveLength(2);
  });

  it('ignores a click outside the sheet and does not preview to it', () => {
    const { click, move } = renderLayer();
    act(() => {
      useScaleStore.getState().openPopover();
      useScaleStore.getState().setTab('calibrate');
    });
    click(0.25, 0.5);
    move(1.4, 0.5);
    expect(line()).toBeNull();
    click(1.4, 0.5);
    expect(useScaleStore.getState().points).toHaveLength(1);
    expect(useScaleStore.getState().outside).toBe(true);
  });

  it('draws nothing once the popover closes', () => {
    const { click } = renderLayer();
    act(() => {
      useScaleStore.getState().openPopover();
      useScaleStore.getState().setTab('calibrate');
    });
    click(0.25, 0.5);
    act(() => useScaleStore.getState().close());
    expect(screen.queryByTestId('group')).toBeNull();
  });
});
