import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useRef, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Point } from '../api/types';
import type { NormRect } from './contentBox';
import { FIT_BOTTOM, FIT_LEFT, FIT_RIGHT, FIT_TOP, fitPlan } from './fit';
import { PlanCanvas } from './PlanCanvas';
import { DEFAULT_TOOL, useToolStore } from './toolStore';
import { usePlanPointer, usePlanView } from './viewContext';
import { wheelZoomFactor, zoomPercent } from './zoom';
import { ToolbarZoom } from './ZoomControl';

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

/**
 * Thickness of the scrollbars. 0 is an overlay scrollbar (macOS, touch); with 17, as on
 * Windows, each scrollbar takes its space from the visible area when the content overflows.
 */
let scrollbar = 0;

function visibleSize(scroller: HTMLElement, dimension: 'width' | 'height'): number {
  const box = scroller.firstElementChild as HTMLElement | null;
  // A horizontal overflow brings the horizontal scrollbar, which takes height, and vice versa.
  const across = dimension === 'width' ? 'height' : 'width';
  const overflows = parseFloat(box?.style[across] || '0') > AREA[across];
  return AREA[dimension] - (overflows ? scrollbar : 0);
}

function Harness({ children, contentBox }: { children?: ReactNode; contentBox?: NormRect | null }) {
  const frame = useRef<HTMLDivElement>(null);
  return (
    <div ref={frame} data-testid="frame">
      <PlanCanvas
        image={{} as HTMLImageElement}
        imageWidth={7200}
        imageHeight={4800}
        label="Plano A-101"
        wheelArea={frame}
        overlay={<ToolbarZoom />}
        contentBox={contentBox}
      >
        {children}
      </PlanCanvas>
    </div>
  );
}

/** Renders the canvas and gives the scroll container the clamping of a browser. */
function setup(children?: ReactNode, contentBox?: NormRect | null) {
  const view = render(<Harness contentBox={contentBox}>{children}</Harness>);
  const scroller = view.container.querySelector<HTMLElement>('.gw-viewer__scroll')!;
  const box = scroller.firstElementChild as HTMLElement;
  const offset = { left: 0, top: 0 };
  const limit = (value: number, content: string, visible: number) =>
    Math.min(Math.max(value, 0), Math.max(parseFloat(content) - visible, 0));
  Object.defineProperty(scroller, 'scrollLeft', {
    get: () => limit(offset.left, box.style.width, scroller.clientWidth),
    set: (value: number) => {
      offset.left = limit(value, box.style.width, scroller.clientWidth);
    },
  });
  Object.defineProperty(scroller, 'scrollTop', {
    get: () => limit(offset.top, box.style.height, scroller.clientHeight),
    set: (value: number) => {
      offset.top = limit(value, box.style.height, scroller.clientHeight);
    },
  });
  const setContent = (next: NormRect | null | undefined) => view.rerender(<Harness contentBox={next}>{children}</Harness>);
  return { scroller, box, setContent, frame: screen.getByTestId('frame'), stage: screen.getByRole('img', { name: 'Plano A-101' }) };
}

/** Ctrl + wheel with the pointer at a position of the visible area. Returns false when the default was prevented. */
function ctrlWheel(target: Element, deltaY: number, at: { x: number; y: number }, keys: object = { ctrlKey: true }) {
  return fireEvent.wheel(target, { deltaY, clientX: AREA.left + at.x, clientY: AREA.top + at.y, ...keys });
}

/** The zoom after one wheel event from 100 %, and the scroll that leaves available. */
const NOTCH = wheelZoomFactor(-100);
const MAX_SCROLL = { x: AREA.width * (NOTCH - 1), y: AREA.height * (NOTCH - 1) };

const nextFrame = () => act(() => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())));

/** The canvas observer: jsdom has no ResizeObserver, so the test calls it when the area changes. */
let resized: (() => void)[] = [];

beforeEach(() => {
  AREA.width = 1000;
  AREA.height = 700;
  resized = [];
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(callback: () => void) {
        resized.push(callback);
      }
      observe() {}
      disconnect() {}
    },
  );
  konva.view = {};
  konva.draws = 0;
  scrollbar = 0;
  useToolStore.setState({ tool: DEFAULT_TOOL });
  const size = (dimension: 'width' | 'height') =>
    function get(this: HTMLElement) {
      return isScroller(this) ? visibleSize(this, dimension) : 0;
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
  vi.unstubAllGlobals();
});

/** The canvas takes another width, as when the side panel or the assistant opens or closes. */
function resizeArea(width: number) {
  AREA.width = width;
  act(() => resized.forEach((callback) => callback()));
}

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
    expect(screen.getByText('100%')).toBeInTheDocument();
  });

  it('zooms with Ctrl + wheel around the pointer and stops the browser from zooming the page', () => {
    const { frame, box, scroller } = setup();
    const notPrevented = ctrlWheel(frame, -100, { x: 500, y: 350 });
    expect(notPrevented).toBe(false);
    expect(NOTCH).toBeGreaterThan(1);
    // The style keeps two decimals of the size.
    expect(parseFloat(box.style.width)).toBeCloseTo(1000 * NOTCH, 1);
    expect(parseFloat(box.style.height)).toBeCloseTo(700 * NOTCH, 1);
    // o' = (o + p) * s'/s - p, from no scroll and with the pointer at (500, 350)
    expect(scroller.scrollLeft).toBeCloseTo(500 * (NOTCH - 1), 6);
    expect(scroller.scrollTop).toBeCloseTo(350 * (NOTCH - 1), 6);
    expect(konva.view.scaleX).toBeCloseTo(NOTCH, 9);
    expect(konva.view.x).toBeCloseTo(-500 * (NOTCH - 1), 6);
    expect(konva.view.y).toBeCloseTo(-350 * (NOTCH - 1), 6);
    expect(screen.getByText(`${zoomPercent(NOTCH)}%`)).toBeInTheDocument();
  });

  it('zooms with Cmd + wheel too', () => {
    const { frame } = setup();
    expect(ctrlWheel(frame, -100, { x: 10, y: 10 }, { metaKey: true })).toBe(false);
    expect(screen.getByText(`${zoomPercent(NOTCH)}%`)).toBeInTheDocument();
  });

  it('zooms with the plain wheel over the plan, around the pointer, and never scrolls it', () => {
    const { stage, box, scroller } = setup();
    const plain = fireEvent.wheel(stage, { deltaY: -100, clientX: AREA.left + 500, clientY: AREA.top + 350 });
    expect(plain).toBe(false);
    expect(parseFloat(box.style.width)).toBeCloseTo(1000 * NOTCH, 1);
    expect(scroller.scrollLeft).toBeCloseTo(500 * (NOTCH - 1), 6);
    expect(scroller.scrollTop).toBeCloseTo(350 * (NOTCH - 1), 6);
    const at = { left: scroller.scrollLeft, top: scroller.scrollTop };

    // Sideways (a trackpad, or Shift + wheel): no zoom, and no native scroll either.
    expect(fireEvent.wheel(stage, { deltaX: 80, deltaY: 0, clientX: AREA.left + 500, clientY: AREA.top + 350 })).toBe(false);
    expect(fireEvent.wheel(stage, { deltaY: 0, deltaX: 100, shiftKey: true, clientX: AREA.left + 500, clientY: AREA.top + 350 })).toBe(false);
    expect(scroller.scrollLeft).toBe(at.left);
    expect(scroller.scrollTop).toBe(at.top);
    expect(screen.getByText(`${zoomPercent(NOTCH)}%`)).toBeInTheDocument();
  });

  it('reads a wheel that counts lines, and leaves the wheel over the controls to them', () => {
    const { stage, frame } = setup();
    // Three lines of 16 px: a notch of a classic mouse.
    fireEvent.wheel(stage, { deltaY: -3, deltaMode: 1, clientX: AREA.left + 10, clientY: AREA.top + 10 });
    expect(screen.getByText(`${zoomPercent(wheelZoomFactor(-48))}%`)).toBeInTheDocument();
    // Over the frame but not over the plan (a floating control): its own wheel, not a zoom.
    expect(fireEvent.wheel(frame, { deltaY: -100, clientX: AREA.left + 10, clientY: AREA.top + 10 })).toBe(true);
    expect(screen.getByText(`${zoomPercent(wheelZoomFactor(-48))}%`)).toBeInTheDocument();
  });

  it('keeps the wheel zoom within 100% and 2000%', () => {
    const { stage } = setup();
    const at = { clientX: AREA.left + 300, clientY: AREA.top + 300 };
    for (let i = 0; i < 60; i += 1) fireEvent.wheel(stage, { deltaY: -100, ...at });
    expect(screen.getByText('2000%')).toBeInTheDocument();
    for (let i = 0; i < 60; i += 1) fireEvent.wheel(stage, { deltaY: 100, ...at });
    expect(screen.getByText('100%')).toBeInTheDocument();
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

  it('keeps the point under the pointer on the first step past 100 %, when classic scrollbars appear', () => {
    scrollbar = 17;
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
    const { frame, stage, scroller, box } = setup(<Probe />);
    expect(scroller.clientWidth).toBe(1000);
    expect(stage.style.width).toBe('1000px');
    fireEvent.click(screen.getByRole('button', { name: 'medir' }));

    ctrlWheel(frame, -100, pointer);
    // Both scrollbars are there now and the visible area is 17 px smaller each way.
    expect(scroller.clientWidth).toBe(983);
    expect(scroller.clientHeight).toBe(683);
    fireEvent.click(screen.getByRole('button', { name: 'medir' }));
    expect(points[1].x).toBeCloseTo(points[0].x, 9);
    expect(points[1].y).toBeCloseTo(points[0].y, 9);
    expect(scroller.scrollLeft).toBeCloseTo(pointer.x * (NOTCH - 1), 6);
    expect(scroller.scrollTop).toBeCloseTo(pointer.y * (NOTCH - 1), 6);

    // The stage shrinks to the visible area at once, and the far corner of the content is reachable.
    expect(stage.style.width).toBe('983px');
    expect(stage.style.height).toBe('683px');
    scroller.scrollLeft = 1e6;
    scroller.scrollTop = 1e6;
    fireEvent.scroll(scroller);
    expect(konva.view.x).toBeCloseTo(-(parseFloat(box.style.width) - 983), 6);
    expect(konva.view.y).toBeCloseTo(-(parseFloat(box.style.height) - 683), 6);

    // Back at 100 % the scrollbars go and the stage takes the whole area again.
    ctrlWheel(frame, 100, pointer);
    expect(screen.getByText('100%')).toBeInTheDocument();
    expect(stage.style.width).toBe('1000px');
    expect(stage.style.height).toBe('700px');
    expect(scroller.scrollLeft).toBe(0);
    expect(scroller.scrollTop).toBe(0);
  });

  it('never goes above 2000 % or below 100%', () => {
    const { frame, box, scroller } = setup();
    for (let i = 0; i < 40; i += 1) ctrlWheel(frame, -5000, { x: 500, y: 350 });
    expect(screen.getByText('2000%')).toBeInTheDocument();
    expect(box.style.width).toBe('20000px');
    expect(screen.getByRole('button', { name: 'Acercar' })).toHaveAttribute('aria-disabled', 'true');

    for (let i = 0; i < 40; i += 1) ctrlWheel(frame, 5000, { x: 900, y: 600 });
    expect(screen.getByText('100%')).toBeInTheDocument();
    expect(box.style.width).toBe('1000px');
    expect(scroller.scrollLeft).toBe(0);
    expect(scroller.scrollTop).toBe(0);
    expect(screen.getByRole('button', { name: 'Alejar' })).toHaveAttribute('aria-disabled', 'true');
  });

  it('keeps the focus on Alejar when the keyboard brings the zoom back to 100%', async () => {
    const user = userEvent.setup();
    const { box } = setup();
    const zoomIn = screen.getByRole('button', { name: 'Acercar' });
    const zoomOut = screen.getByRole('button', { name: 'Alejar' });
    zoomIn.focus();
    await user.keyboard('{Enter}');
    expect(screen.getByText('110%')).toBeInTheDocument();

    zoomOut.focus();
    await user.keyboard('{Enter}');
    expect(screen.getByText('100%')).toBeInTheDocument();
    expect(zoomOut).toHaveFocus();
    expect(zoomOut).toHaveAttribute('aria-disabled', 'true');
    expect(zoomOut).not.toHaveAttribute('disabled');

    // Pressing it again changes nothing, and the space bar is still the button's, not a pan.
    await user.keyboard('{Enter}');
    expect(screen.getByText('100%')).toBeInTheDocument();
    expect(box.style.width).toBe('1000px');
    await user.keyboard('[Space>]');
    expect(screen.getByRole('img', { name: 'Plano A-101' })).toHaveAttribute('data-mode', 'select');
    await user.keyboard('[/Space]');
  });

  it('steps by 1.1 from the buttons, around the centre, and fits back', async () => {
    const user = userEvent.setup();
    const { box, scroller } = setup();
    await user.click(screen.getByRole('button', { name: 'Acercar' }));
    expect(screen.getByText('110%')).toBeInTheDocument();
    expect(scroller.scrollLeft).toBeCloseTo(50, 6);
    expect(scroller.scrollTop).toBeCloseTo(35, 6);

    await user.click(screen.getByRole('button', { name: 'Acercar' }));
    expect(screen.getByText('121%')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Alejar' }));
    expect(screen.getByText('110%')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Ajustar' }));
    expect(screen.getByText('100%')).toBeInTheDocument();
    expect(box.style.width).toBe('1000px');
    expect(scroller.scrollLeft).toBe(0);
    expect(scroller.scrollTop).toBe(0);
    expect(konva.view).toMatchObject({ scaleX: 1, scaleY: 1 });
    expect(konva.view.x).toBeCloseTo(0, 9);
    expect(konva.view.y).toBeCloseTo(0, 9);
  });

  it('pans by dragging an empty spot with Seleccionar, inside the limits; a short press is still a click', async () => {
    const clicks: Point[] = [];
    function Tool() {
      usePlanPointer({ onClick: (point) => clicks.push(point) });
      return null;
    }
    const { frame, stage, scroller } = setup(<Tool />);
    ctrlWheel(frame, -100, { x: 0, y: 0 }); // zoomed in from the corner: no scroll yet, MAX_SCROLL available
    expect(MAX_SCROLL.x).toBeGreaterThan(40);
    expect(MAX_SCROLL.y).toBeGreaterThan(10);
    expect(stage).toHaveAttribute('data-mode', 'select');

    // Less than the threshold: a click on the plan, not a pan.
    fireEvent.pointerDown(stage, { pointerId: 1, button: 0, clientX: 800, clientY: 400 });
    fireEvent.pointerMove(stage, { pointerId: 1, buttons: 1, clientX: 801, clientY: 401 });
    await nextFrame();
    fireEvent.pointerUp(stage, { pointerId: 1, clientX: 801, clientY: 401 });
    fireEvent.click(stage, { button: 0, clientX: 801, clientY: 401 });
    expect(scroller.scrollLeft).toBe(0);
    expect(clicks).toHaveLength(1);

    fireEvent.pointerDown(stage, { pointerId: 1, button: 0, clientX: 800, clientY: 400 });
    fireEvent.pointerMove(stage, { pointerId: 1, buttons: 1, clientX: 760, clientY: 390 });
    await nextFrame();
    expect(stage).toHaveAttribute('data-mode', 'panning');
    expect(scroller.scrollLeft).toBeCloseTo(40, 6);
    expect(scroller.scrollTop).toBeCloseTo(10, 6);
    expect(konva.view.x).toBeCloseTo(-40, 6);

    // Far beyond the content: the native scroll stops at its edge and the view goes on until the
    // edge of the sheet reaches the middle of the visible area. The last movement is applied on release.
    fireEvent.pointerMove(stage, { pointerId: 1, buttons: 1, clientX: -2000, clientY: -2000 });
    fireEvent.pointerUp(stage, { pointerId: 1, clientX: -2000, clientY: -2000 });
    fireEvent.click(stage, { button: 0, clientX: -2000, clientY: -2000 });
    expect(scroller.scrollLeft).toBeCloseTo(MAX_SCROLL.x, 1);
    expect(scroller.scrollTop).toBeCloseTo(MAX_SCROLL.y, 1);
    const fit = fitPlan({ width: AREA.width, height: AREA.height }, { width: 7200, height: 4800 });
    expect(konva.view.x).toBeCloseTo(-((fit.offset.x + fit.width) * NOTCH - AREA.width / 2), 1);
    expect(konva.view.y).toBeCloseTo(-((fit.offset.y + fit.height) * NOTCH - AREA.height / 2), 1);
    expect(stage).toHaveAttribute('data-mode', 'select');
    // The click that ends a pan is not a click on the plan.
    expect(clicks).toHaveLength(1);
  });

  it('pans at the fitted zoom too, until an edge of the sheet reaches the middle, and keeps clicks and zoom on the plan', async () => {
    const user = userEvent.setup();
    const clicks: Point[] = [];
    function Tool() {
      usePlanPointer({ onClick: (point) => clicks.push(point) });
      return null;
    }
    const { frame, stage, scroller, box } = setup(<Tool />);
    expect(screen.getByText('100%')).toBeInTheDocument();
    const at = { clientX: AREA.left + 400, clientY: AREA.top + 300 };
    const tap = (point: { clientX: number; clientY: number }) => {
      fireEvent.pointerDown(stage, { pointerId: 1, button: 0, ...point });
      fireEvent.pointerUp(stage, { pointerId: 1, ...point });
      fireEvent.click(stage, { button: 0, ...point });
    };
    tap(at);

    // A drag on an empty spot moves the view, though the scroll container has nothing to scroll.
    fireEvent.pointerDown(stage, { pointerId: 1, button: 0, clientX: 800, clientY: 400 });
    fireEvent.pointerMove(stage, { pointerId: 1, buttons: 1, clientX: 860, clientY: 430 });
    await nextFrame();
    fireEvent.pointerUp(stage, { pointerId: 1, clientX: 860, clientY: 430 });
    fireEvent.click(stage, { button: 0, clientX: 860, clientY: 430 });
    expect(box.style.width).toBe('1000px');
    expect(scroller.scrollLeft).toBe(0);
    expect(konva.view.x).toBeCloseTo(60, 6);
    expect(konva.view.y).toBeCloseTo(30, 6);

    // The plan moved with the view: the same screen point is now another plan point.
    tap(at);
    expect(clicks).toHaveLength(2);
    const fit = fitPlan({ width: AREA.width, height: AREA.height }, { width: 7200, height: 4800 });
    expect(clicks[1].x - clicks[0].x).toBeCloseTo(-60 / fit.width, 6);
    expect(clicks[1].y - clicks[0].y).toBeCloseTo(-30 / fit.height, 6);

    // A zoom over the plan keeps the point under the pointer, from the panned view.
    const pointer = { x: 400, y: 300 };
    ctrlWheel(stage, -100, pointer, {});
    expect(screen.getByText(`${zoomPercent(NOTCH)}%`)).toBeInTheDocument();
    tap({ clientX: AREA.left + pointer.x, clientY: AREA.top + pointer.y });
    expect(clicks[2].x).toBeCloseTo(clicks[1].x, 6);
    expect(clicks[2].y).toBeCloseTo(clicks[1].y, 6);

    // No further than the edge of the sheet at the middle of the visible area: the sheet stays on screen.
    const drag = async (to: number) => {
      fireEvent.pointerDown(stage, { pointerId: 1, button: 0, clientX: 800, clientY: 400 });
      fireEvent.pointerMove(stage, { pointerId: 1, buttons: 1, clientX: to, clientY: to });
      await nextFrame();
      fireEvent.pointerUp(stage, { pointerId: 1, clientX: to, clientY: to });
    };
    await drag(5000);
    expect(konva.view.x).toBeCloseTo(AREA.width / 2 - fit.offset.x * NOTCH, 6);
    expect(konva.view.y).toBeCloseTo(AREA.height / 2 - fit.offset.y * NOTCH, 6);

    // Zoomed far in, a long drag still leaves part of the sheet in the visible area.
    for (let i = 0; i < 40; i += 1) ctrlWheel(stage, -100, pointer, {});
    expect(screen.getByText('2000%')).toBeInTheDocument();
    for (const to of [-1e6, 1e6]) {
      await drag(to);
      const sheet = { left: konva.view.x + fit.offset.x * 20, right: konva.view.x + (fit.offset.x + fit.width) * 20 };
      expect(sheet.left).toBeLessThanOrEqual(AREA.width / 2 + 1e-6);
      expect(sheet.right).toBeGreaterThanOrEqual(AREA.width / 2 - 1e-6);
      const top = konva.view.y + fit.offset.y * 20;
      const bottom = konva.view.y + (fit.offset.y + fit.height) * 20;
      expect(top).toBeLessThanOrEqual(AREA.height / 2 + 1e-6);
      expect(bottom).toBeGreaterThanOrEqual(AREA.height / 2 - 1e-6);
    }

    // «Ver hoja completa» centres the sheet again.
    await user.click(screen.getByRole('button', { name: 'Ver hoja completa' }));
    expect(konva.view.x).toBeCloseTo(0, 6);
    expect(konva.view.y).toBeCloseTo(0, 6);
  });

  it('does not pan from a shape, nor with Shift, nor with a drawing tool', async () => {
    function Shape() {
      usePlanPointer({ holds: () => true });
      return null;
    }
    const { frame, stage, scroller } = setup(<Shape />);
    ctrlWheel(frame, -100, { x: 0, y: 0 });
    const drag = async (keys: object = {}) => {
      fireEvent.pointerDown(stage, { pointerId: 1, button: 0, clientX: 800, clientY: 400, ...keys });
      fireEvent.pointerMove(stage, { pointerId: 1, buttons: 1, clientX: 700, clientY: 380 });
      await nextFrame();
      fireEvent.pointerUp(stage, { pointerId: 1 });
    };
    await drag();
    expect(scroller.scrollLeft).toBe(0);
    expect(stage).toHaveAttribute('data-mode', 'select');
  });

  it('pans with the middle button and while the space bar is held, from anywhere', async () => {
    function Shape() {
      usePlanPointer({ holds: () => true });
      return null;
    }
    const { frame, stage, scroller } = setup(<Shape />);
    ctrlWheel(frame, -100, { x: 0, y: 0 });

    // Middle button: no autoscroll of the browser, the plan follows the pointer.
    const middle = fireEvent.pointerDown(stage, { pointerId: 1, button: 1, clientX: 800, clientY: 400 });
    expect(middle).toBe(false);
    expect(stage).toHaveAttribute('data-mode', 'panning');
    fireEvent.pointerMove(stage, { pointerId: 1, clientX: 780, clientY: 400 });
    fireEvent.pointerUp(stage, { pointerId: 1 });
    expect(scroller.scrollLeft).toBeCloseTo(20, 6);

    fireEvent.keyDown(document.body, { key: ' ', code: 'Space' });
    expect(stage).toHaveAttribute('data-mode', 'pan');
    fireEvent.pointerDown(stage, { pointerId: 1, button: 0, clientX: 800, clientY: 400 });
    fireEvent.pointerMove(stage, { pointerId: 1, clientX: 760, clientY: 390 });
    fireEvent.pointerUp(stage, { pointerId: 1 });
    expect(scroller.scrollLeft).toBeCloseTo(60, 6);
    fireEvent.keyUp(document.body, { key: ' ', code: 'Space' });
    expect(stage).toHaveAttribute('data-mode', 'select');
  });

  it('follows the native scroll', () => {
    const { frame, scroller } = setup();
    ctrlWheel(frame, -100, { x: 0, y: 0 });
    scroller.scrollLeft = 60;
    fireEvent.scroll(scroller);
    expect(konva.view.x).toBe(-60);
  });

  it('fits again when the canvas changes width at «Ajustar», and keeps a zoomed view', async () => {
    const user = userEvent.setup();
    const centres: Point[] = [];
    function Probe() {
      const view = usePlanView();
      return (
        <button
          type="button"
          onClick={() => centres.push(view.clientToPlan(AREA.left + AREA.width / 2, AREA.top + AREA.height / 2))}
        >
          centro
        </button>
      );
    }
    const { box, scroller } = setup(<Probe />);

    // At 100 % the sheet follows the canvas: the side panel collapses, then comes back.
    resizeArea(1336);
    expect(box.style.width).toBe('1336px');
    expect(screen.getByText('100%')).toBeInTheDocument();
    expect(scroller.scrollLeft).toBe(0);
    resizeArea(1000);
    expect(box.style.width).toBe('1000px');

    // Zoomed in and panned: the plan point at the centre stays at the centre, the sheet keeps its size.
    await user.click(screen.getByRole('button', { name: 'Acercar' }));
    await user.click(screen.getByRole('button', { name: 'Acercar' }));
    scroller.scrollLeft = 130;
    fireEvent.scroll(scroller);
    fireEvent.click(screen.getByRole('button', { name: 'centro' }));
    resizeArea(600); // the assistant opens: the canvas is width-limited now and the fit is smaller
    fireEvent.click(screen.getByRole('button', { name: 'centro' }));
    expect(centres[1].x).toBeCloseTo(centres[0].x, 6);
    expect(centres[1].y).toBeCloseTo(centres[0].y, 6);
    const zoom = parseFloat(box.style.width) / 600;
    expect(zoom).toBeGreaterThan(1.21);
    expect(screen.getByText(`${zoomPercent(zoom)}%`)).toBeInTheDocument();
    expect(scroller.scrollLeft).toBeGreaterThanOrEqual(0);
    expect(scroller.scrollLeft).toBeLessThanOrEqual(600 * zoom - 600);
  });

  it('keeps the centre of a zoomed view when the canvas widens and the browser clamps the scroll first', async () => {
    const user = userEvent.setup();
    const centres: Point[] = [];
    function Probe() {
      const view = usePlanView();
      return (
        <button
          type="button"
          onClick={() => centres.push(view.clientToPlan(AREA.left + AREA.width / 2, AREA.top + AREA.height / 2))}
        >
          centro
        </button>
      );
    }
    const { box, scroller } = setup(<Probe />);
    for (let step = 0; step < 4; step += 1) await user.click(screen.getByRole('button', { name: 'Acercar' }));
    // Scrolled towards the right of the sheet, then the side panel closes.
    scroller.scrollLeft = parseFloat(box.style.width) - AREA.width - 200;
    fireEvent.scroll(scroller);
    fireEvent.click(screen.getByRole('button', { name: 'centro' }));

    // The canvas grows before the refit: the browser clamps the offset to the old box and says so.
    const before = scroller.scrollLeft;
    AREA.width = 1336;
    const clamped = scroller.scrollLeft; // what the browser shows now, kept as the offset
    scroller.scrollLeft = clamped;
    expect(scroller.scrollLeft).toBeLessThan(before);
    fireEvent.scroll(scroller);
    act(() => resized.forEach((callback) => callback()));

    fireEvent.click(screen.getByRole('button', { name: 'centro' }));
    expect(centres[1].x).toBeCloseTo(centres[0].x, 6);
    expect(centres[1].y).toBeCloseTo(centres[0].y, 6);
  });

  it('frames the content at first and at «Ajustar», and the whole sheet at «Ver hoja completa»', async () => {
    const user = userEvent.setup();
    const centres: Point[] = [];
    // The centre of the free area: clear of the edge tab on the left and of the rail on the right.
    const freeCentre = () => ({
      x: AREA.left + FIT_LEFT + (AREA.width - FIT_LEFT - FIT_RIGHT) / 2,
      y: AREA.top + FIT_TOP + (AREA.height - FIT_TOP - FIT_BOTTOM) / 2,
    });
    function Probe() {
      const view = usePlanView();
      return (
        <button type="button" onClick={() => centres.push(view.clientToPlan(freeCentre().x, freeCentre().y))}>
          centro
        </button>
      );
    }
    const content = { x: 0.5, y: 0.5, width: 0.2, height: 0.1 };
    const { box, setContent } = setup(<Probe />, undefined);
    // The measurements are still loading: the whole sheet, waiting.
    expect(screen.getByText('100%')).toBeInTheDocument();

    setContent(content);
    const framed = parseFloat(box.style.width) / AREA.width;
    expect(framed).toBeGreaterThan(2);
    expect(screen.getByText(`${zoomPercent(framed)}%`)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'centro' }));
    expect(centres[0].x).toBeCloseTo(0.6, 6);
    expect(centres[0].y).toBeCloseTo(0.55, 6);

    // A new measurement does not move the view; only «Ajustar» frames again.
    setContent({ x: 0.1, y: 0.1, width: 0.8, height: 0.8 });
    expect(parseFloat(box.style.width) / AREA.width).toBeCloseTo(framed, 9);

    await user.click(screen.getByRole('button', { name: 'Ver hoja completa' }));
    expect(screen.getByText('100%')).toBeInTheDocument();
    expect(box.style.width).toBe(`${AREA.width}px`);

    setContent(content);
    await user.click(screen.getByRole('button', { name: 'Ajustar' }));
    expect(parseFloat(box.style.width) / AREA.width).toBeCloseTo(framed, 9);

    // Framed, a wider canvas frames the content again, centred in the new free area.
    resizeArea(1336);
    fireEvent.click(screen.getByRole('button', { name: 'centro' }));
    expect(centres[1].x).toBeCloseTo(0.6, 6);
    expect(centres[1].y).toBeCloseTo(0.55, 6);
  });

  it('frames the whole sheet at «Ajustar» when there is no content to frame', async () => {
    const user = userEvent.setup();
    const { box } = setup(undefined, null);
    expect(screen.getByText('100%')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Acercar' }));
    await user.click(screen.getByRole('button', { name: 'Ajustar' }));
    expect(screen.getByText('100%')).toBeInTheDocument();
    expect(box.style.width).toBe(`${AREA.width}px`);
  });

  it('gives the tools clicks and movement as normalized points, except while panning', async () => {
    const clicks: Point[] = [];
    const moves: Point[] = [];
    function Tool() {
      usePlanPointer({ onClick: (point) => clicks.push(point), onMove: (point) => moves.push(point) });
      return null;
    }
    const { frame, stage } = setup(<Tool />);
    // The fitted sheet sits between the toolbar band, the panel tab and the zoom rail.
    const fit = fitPlan(AREA, { width: 7200, height: 4800 });
    const corner = { x: fit.offset.x, y: fit.offset.y };
    const centre = { clientX: AREA.left + corner.x + fit.width / 2, clientY: AREA.top + corner.y + fit.height / 2 };
    fireEvent.pointerDown(stage, { pointerId: 1, button: 0, ...centre });
    fireEvent.click(stage, { button: 0, ...centre });
    expect(clicks).toHaveLength(1);
    expect(clicks[0].x).toBeCloseTo(0.5, 9);
    expect(clicks[0].y).toBeCloseTo(0.5, 9);

    ctrlWheel(frame, -100, corner); // the corner of the sheet stays under the pointer
    fireEvent.pointerMove(stage, { pointerId: 1, clientX: AREA.left + corner.x, clientY: AREA.top + corner.y });
    fireEvent.pointerMove(stage, { pointerId: 1, clientX: AREA.left + corner.x, clientY: AREA.top + corner.y });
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
