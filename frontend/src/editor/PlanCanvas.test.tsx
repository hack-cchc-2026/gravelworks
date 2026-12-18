import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useRef, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Point } from '../api/types';
import { PlanCanvas } from './PlanCanvas';
import { DEFAULT_TOOL, useToolStore } from './toolStore';
import { usePlanPointer, usePlanView } from './viewContext';

/**
 * Konva needs a real canvas, so the stage is replaced by plain elements and a stand-in
 * for the group that receives scroll and zoom. What is under test is the wiring around
 * it: the size of the scrollable box, the scroll offsets and the transform of the group.
 */
const konva = vi.hoisted(() => ({ view: {} as Record<string, number>, draws: 0 }));

vi.mock('react-konva', async () => {
  const { useImperativeHandle } = await import('react');
  type Props = { children?: ReactNode; ref?: React.Ref<unknown> };
  const node = {
    setAttrs: (attrs: Record<string, number>) => Object.assign(konva.view, attrs),
    getLayer: () => ({ batchDraw: () => (konva.draws += 1) }),
  };
  const Group = ({ children, ref }: Props) => {
    useImperativeHandle(ref, () => node, []);
    return <div>{children}</div>;
  };
  return {
    Stage: ({ children }: Props) => <div data-testid="stage">{children}</div>,
    Layer: ({ children }: Props) => <div>{children}</div>,
    Group,
    Image: () => null,
  };
});

// Layout of the test: the visible area of the canvas is 1000 × 700 and starts at (300, 56).
const AREA = { left: 300, top: 56, width: 1000, height: 700 };
const isScroller = (el: Element) => el.classList.contains('gw-viewer__scroll');

function Harness({ children }: { children?: ReactNode }) {
  const frame = useRef<HTMLDivElement>(null);
  return (
    <div ref={frame} data-testid="frame">
      <PlanCanvas image={{} as HTMLImageElement} imageWidth={7200} imageHeight={4800} label="Plano A-101" wheelArea={frame}>
        {children}
      </PlanCanvas>
    </div>
  );
}

/** Renders the canvas and gives the scroll container the clamping of a browser. */
function setup(children?: ReactNode) {
  const view = render(<Harness>{children}</Harness>);
  const scroller = view.container.querySelector<HTMLElement>('.gw-viewer__scroll')!;
  const box = scroller.firstElementChild as HTMLElement;
  const offset = { left: 0, top: 0 };
  const limit = (value: number, content: string, visible: number) =>
    Math.min(Math.max(value, 0), Math.max(parseFloat(content) - visible, 0));
  Object.defineProperty(scroller, 'scrollLeft', {
    get: () => limit(offset.left, box.style.width, AREA.width),
    set: (value: number) => {
      offset.left = limit(value, box.style.width, AREA.width);
    },
  });
  Object.defineProperty(scroller, 'scrollTop', {
    get: () => limit(offset.top, box.style.height, AREA.height),
    set: (value: number) => {
      offset.top = limit(value, box.style.height, AREA.height);
    },
  });
  return { scroller, box, frame: screen.getByTestId('frame'), stage: screen.getByRole('img', { name: 'Plano A-101' }) };
}

/** Ctrl + wheel with the pointer at a position of the visible area. Returns false when the default was prevented. */
function ctrlWheel(target: Element, deltaY: number, at: { x: number; y: number }, keys: object = { ctrlKey: true }) {
  return fireEvent.wheel(target, { deltaY, clientX: AREA.left + at.x, clientY: AREA.top + at.y, ...keys });
}

const nextFrame = () => act(() => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())));

beforeEach(() => {
  konva.view = {};
  konva.draws = 0;
  useToolStore.setState({ tool: DEFAULT_TOOL });
  const size = (dimension: 'width' | 'height') =>
    function get(this: HTMLElement) {
      return isScroller(this) ? AREA[dimension] : 0;
    };
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(size('width'));
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(size('height'));
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function rect(this: HTMLElement) {
    const area = isScroller(this) ? AREA : { left: 0, top: 0, width: 0, height: 0 };
    return { ...area, x: area.left, y: area.top, right: area.left + area.width, bottom: area.top + area.height, toJSON: () => area };
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('PlanCanvas', () => {
  it('opens with the whole sheet: a box of the size of the container and no scroll', () => {
    const { box, stage } = setup();
    expect(screen.getByTestId('stage')).toBeInTheDocument();
    expect(box.style.width).toBe('1000px');
    expect(box.style.height).toBe('700px');
    expect(stage.style.width).toBe('1000px');
    expect(konva.view).toMatchObject({ scaleX: 1, scaleY: 1 });
    expect(konva.view.x).toBeCloseTo(0, 9);
    expect(konva.view.y).toBeCloseTo(0, 9);
    expect(screen.getByText('100 %')).toBeInTheDocument();
  });

  it('zooms with Ctrl + wheel around the pointer and stops the browser from zooming the page', () => {
    const { frame, box, scroller } = setup();
    const notPrevented = ctrlWheel(frame, -100, { x: 500, y: 350 });
    expect(notPrevented).toBe(false);
    expect(box.style.width).toBe('1050px');
    expect(box.style.height).toBe('735px');
    expect(scroller.scrollLeft).toBeCloseTo(25, 6);
    expect(scroller.scrollTop).toBeCloseTo(17.5, 6);
    expect(konva.view.scaleX).toBeCloseTo(1.05, 9);
    expect(konva.view.x).toBeCloseTo(-25, 6);
    expect(konva.view.y).toBeCloseTo(-17.5, 6);
    expect(screen.getByText('105 %')).toBeInTheDocument();
  });

  it('zooms with Cmd + wheel too', () => {
    const { frame } = setup();
    expect(ctrlWheel(frame, -100, { x: 10, y: 10 }, { metaKey: true })).toBe(false);
    expect(screen.getByText('105 %')).toBeInTheDocument();
  });

  it('leaves the wheel alone without Ctrl or Cmd, so it scrolls', () => {
    const { frame } = setup();
    expect(ctrlWheel(frame, -100, { x: 500, y: 350 }, {})).toBe(true);
    expect(screen.getByText('100 %')).toBeInTheDocument();
  });

  it('keeps the plan point under the pointer through a run of wheel events', () => {
    const pointer = { x: 731, y: 218 };
    const points: Point[] = [];
    function Probe() {
      const view = usePlanView();
      return (
        <button type="button" onClick={() => points.push(view.clientToPlan(AREA.left + pointer.x, AREA.top + pointer.y))}>
          medir
        </button>
      );
    }
    const { frame } = setup(<Probe />);
    fireEvent.click(screen.getByRole('button', { name: 'medir' }));
    for (const delta of [-100, -100, -7, -240, -3, 100, -100, -100]) ctrlWheel(frame, delta, pointer);
    fireEvent.click(screen.getByRole('button', { name: 'medir' }));
    expect(points[1].x).toBeCloseTo(points[0].x, 9);
    expect(points[1].y).toBeCloseTo(points[0].y, 9);
  });

  it('never goes above 2000 % or below 100 %', () => {
    const { frame, box, scroller } = setup();
    for (let i = 0; i < 40; i += 1) ctrlWheel(frame, -5000, { x: 500, y: 350 });
    expect(screen.getByText('2000 %')).toBeInTheDocument();
    expect(box.style.width).toBe('20000px');
    expect(screen.getByRole('button', { name: 'Acercar' })).toBeDisabled();

    for (let i = 0; i < 40; i += 1) ctrlWheel(frame, 5000, { x: 900, y: 600 });
    expect(screen.getByText('100 %')).toBeInTheDocument();
    expect(box.style.width).toBe('1000px');
    expect(scroller.scrollLeft).toBe(0);
    expect(scroller.scrollTop).toBe(0);
    expect(screen.getByRole('button', { name: 'Alejar' })).toBeDisabled();
  });

  it('steps by 1.1 from the buttons, around the centre, and fits back', async () => {
    const user = userEvent.setup();
    const { box, scroller } = setup();
    await user.click(screen.getByRole('button', { name: 'Acercar' }));
    expect(screen.getByText('110 %')).toBeInTheDocument();
    expect(scroller.scrollLeft).toBeCloseTo(50, 6);
    expect(scroller.scrollTop).toBeCloseTo(35, 6);

    await user.click(screen.getByRole('button', { name: 'Acercar' }));
    expect(screen.getByText('121 %')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Alejar' }));
    expect(screen.getByText('110 %')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Ajustar' }));
    expect(screen.getByText('100 %')).toBeInTheDocument();
    expect(box.style.width).toBe('1000px');
    expect(scroller.scrollLeft).toBe(0);
    expect(scroller.scrollTop).toBe(0);
    expect(konva.view).toMatchObject({ scaleX: 1, scaleY: 1 });
    expect(konva.view.x).toBeCloseTo(0, 9);
    expect(konva.view.y).toBeCloseTo(0, 9);
  });

  it('pans by dragging with the Mover tool, inside the limits', async () => {
    const { frame, stage, scroller } = setup();
    ctrlWheel(frame, -200, { x: 0, y: 0 }); // 110 %: 100 px and 70 px of scroll available
    expect(stage).toHaveAttribute('data-mode', 'select');
    act(() => useToolStore.getState().setTool('pan'));
    expect(stage).toHaveAttribute('data-mode', 'pan');

    fireEvent.pointerDown(stage, { pointerId: 1, button: 0, clientX: 800, clientY: 400 });
    expect(stage).toHaveAttribute('data-mode', 'panning');
    fireEvent.pointerMove(stage, { pointerId: 1, clientX: 760, clientY: 390 });
    await nextFrame();
    expect(scroller.scrollLeft).toBeCloseTo(40, 6);
    expect(scroller.scrollTop).toBeCloseTo(10, 6);
    expect(konva.view.x).toBeCloseTo(-40, 6);

    // Far beyond the content: the view stops at the edge. The last movement is applied on release.
    fireEvent.pointerMove(stage, { pointerId: 1, clientX: 100, clientY: -500 });
    fireEvent.pointerUp(stage, { pointerId: 1, clientX: 100, clientY: -500 });
    expect(scroller.scrollLeft).toBeCloseTo(100, 6);
    expect(scroller.scrollTop).toBeCloseTo(70, 6);
    expect(konva.view.x).toBeCloseTo(-100, 6);
    expect(konva.view.y).toBeCloseTo(-70, 6);
    expect(stage).toHaveAttribute('data-mode', 'pan');
  });

  it('does not pan with the select tool, but does while the space bar is held', async () => {
    const { frame, stage, scroller } = setup();
    ctrlWheel(frame, -200, { x: 0, y: 0 });

    fireEvent.pointerDown(stage, { pointerId: 1, button: 0, clientX: 800, clientY: 400 });
    fireEvent.pointerMove(stage, { pointerId: 1, clientX: 760, clientY: 390 });
    fireEvent.pointerUp(stage, { pointerId: 1 });
    await nextFrame();
    expect(scroller.scrollLeft).toBe(0);

    fireEvent.keyDown(document.body, { key: ' ', code: 'Space' });
    expect(stage).toHaveAttribute('data-mode', 'pan');
    fireEvent.pointerDown(stage, { pointerId: 1, button: 0, clientX: 800, clientY: 400 });
    fireEvent.pointerMove(stage, { pointerId: 1, clientX: 760, clientY: 390 });
    fireEvent.pointerUp(stage, { pointerId: 1 });
    expect(scroller.scrollLeft).toBeCloseTo(40, 6);
    fireEvent.keyUp(document.body, { key: ' ', code: 'Space' });
    expect(stage).toHaveAttribute('data-mode', 'select');
  });

  it('follows the native scroll', () => {
    const { frame, scroller } = setup();
    ctrlWheel(frame, -200, { x: 0, y: 0 });
    scroller.scrollLeft = 60;
    fireEvent.scroll(scroller);
    expect(konva.view.x).toBe(-60);
  });

  it('gives the tools clicks and movement as normalized points, except while panning', async () => {
    const clicks: Point[] = [];
    const moves: Point[] = [];
    function Tool() {
      usePlanPointer({ onClick: (point) => clicks.push(point), onMove: (point) => moves.push(point) });
      return null;
    }
    const { frame, stage } = setup(<Tool />);
    // The fitted sheet is 858 × 572 at (71, 64): its centre is the centre of the visible area.
    const centre = { clientX: AREA.left + 500, clientY: AREA.top + 350 };
    fireEvent.pointerDown(stage, { pointerId: 1, button: 0, ...centre });
    fireEvent.click(stage, { button: 0, ...centre });
    expect(clicks).toHaveLength(1);
    expect(clicks[0].x).toBeCloseTo(0.5, 9);
    expect(clicks[0].y).toBeCloseTo(0.5, 9);

    ctrlWheel(frame, -200, { x: 71, y: 64 }); // the corner of the sheet stays under the pointer
    fireEvent.pointerMove(stage, { pointerId: 1, clientX: AREA.left + 71, clientY: AREA.top + 64 });
    fireEvent.pointerMove(stage, { pointerId: 1, clientX: AREA.left + 71, clientY: AREA.top + 64 });
    await nextFrame();
    expect(moves).toHaveLength(1);
    expect(moves[0].x).toBeCloseTo(0, 9);
    expect(moves[0].y).toBeCloseTo(0, 9);

    act(() => useToolStore.getState().setTool('pan'));
    fireEvent.pointerDown(stage, { pointerId: 1, button: 0, ...centre });
    fireEvent.pointerUp(stage, { pointerId: 1, ...centre });
    fireEvent.click(stage, { button: 0, ...centre });
    expect(clicks).toHaveLength(1);
  });
});
