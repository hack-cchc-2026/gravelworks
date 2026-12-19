import { describe, expect, it } from 'vitest';
import { planToScreen, screenToPlan } from './coords';
import { fitPlan } from './fit';
import {
  clampZoom,
  refitScroll,
  refitZoom,
  WHEEL_MAX_FACTOR,
  wheelDeltaPx,
  wheelZoomFactor,
  ZOOM_BUTTON_STEP,
  ZOOM_MAX,
  ZOOM_MIN,
  zoomAt,
  zoomPercent,
  type ViewState,
} from './zoom';

const container = { width: 1000, height: 700 };

describe('clampZoom', () => {
  it('keeps the zoom between 1 and 20', () => {
    expect(clampZoom(0.4)).toBe(ZOOM_MIN);
    expect(clampZoom(37)).toBe(ZOOM_MAX);
    expect(clampZoom(2.5)).toBe(2.5);
  });

  it('snaps the float residue of repeated steps back to exactly 1', () => {
    let zoom = 1;
    for (let i = 0; i < 7; i += 1) zoom = clampZoom(zoom * ZOOM_BUTTON_STEP);
    for (let i = 0; i < 7; i += 1) zoom = clampZoom(zoom / ZOOM_BUTTON_STEP);
    expect(zoom).toBe(1);
  });

  it('falls back to the minimum for a value that is not a number', () => {
    expect(clampZoom(Number.NaN)).toBe(ZOOM_MIN);
  });
});

describe('wheelDeltaPx', () => {
  it('passes pixel deltas through', () => {
    expect(wheelDeltaPx({ deltaY: -53, deltaMode: 0 }, 700)).toBe(-53);
  });

  it('converts lines and pages to pixels', () => {
    expect(wheelDeltaPx({ deltaY: 3, deltaMode: 1 }, 700)).toBe(48);
    expect(wheelDeltaPx({ deltaY: -1, deltaMode: 2 }, 700)).toBe(-700);
  });
});

describe('wheelZoomFactor', () => {
  const deltas = [0.5, 1, 2, 5, 10, 25, 48, 60, 98, 99, 100, 101, 120, 150, 240, 1000, 5000, 1e6];

  it('zooms in for a negative delta and out, by the same ratio, for a positive one', () => {
    for (const delta of deltas) {
      expect(wheelZoomFactor(-delta)).toBeGreaterThan(1);
      expect(wheelZoomFactor(delta)).toBeLessThan(1);
      expect(wheelZoomFactor(-delta) * wheelZoomFactor(delta)).toBeCloseTo(1, 12);
    }
  });

  it('grows with the size of the delta, without any step back', () => {
    for (let i = 1; i < deltas.length; i += 1) {
      expect(wheelZoomFactor(-deltas[i])).toBeGreaterThanOrEqual(wheelZoomFactor(-deltas[i - 1]));
    }
    // Strictly growing over the range of real devices, and no jump between 99 and 100.
    expect(wheelZoomFactor(-48)).toBeGreaterThan(wheelZoomFactor(-5));
    expect(wheelZoomFactor(-100) - wheelZoomFactor(-99)).toBeLessThan(0.001);
    expect(wheelZoomFactor(-100)).toBeGreaterThanOrEqual(wheelZoomFactor(-99));
  });

  it('follows a trackpad pinch closely: about 1 % per pixel for small deltas', () => {
    expect(wheelZoomFactor(-1)).toBeCloseTo(1.0096, 3);
    expect(wheelZoomFactor(-5)).toBeCloseTo(1.04, 2);
  });

  it('gives about 11 % for a notch of a mouse wheel, in pixels or in lines', () => {
    expect(wheelZoomFactor(-100)).toBeGreaterThan(1.1);
    expect(wheelZoomFactor(-100)).toBeLessThan(1.12);
    expect(wheelZoomFactor(-48)).toBeGreaterThan(1.1);
    expect(wheelZoomFactor(-48)).toBeLessThan(1.12);
  });

  it('never changes the zoom by more than 15 % in one event', () => {
    for (const delta of deltas) {
      expect(wheelZoomFactor(-delta)).toBeLessThanOrEqual(WHEEL_MAX_FACTOR);
      expect(wheelZoomFactor(delta)).toBeGreaterThanOrEqual(1 / WHEEL_MAX_FACTOR);
    }
    expect(WHEEL_MAX_FACTOR).toBe(1.15);
  });

  it('does nothing without movement', () => {
    expect(wheelZoomFactor(0)).toBe(1);
  });
});

describe('zoomAt', () => {
  const start: ViewState = { zoom: 2, scroll: { x: 300, y: 200 } };

  it("applies o' = (o + p) * s'/s - p on each axis", () => {
    const next = zoomAt(start, { x: 400, y: 100 }, 3, container);
    expect(next.zoom).toBe(3);
    expect(next.scroll.x).toBeCloseTo((300 + 400) * 1.5 - 400, 9);
    expect(next.scroll.y).toBeCloseTo((200 + 100) * 1.5 - 100, 9);
  });

  it('keeps the plan point under the pointer in place', () => {
    const fit = fitPlan(container, { width: 7200, height: 4800 });
    const pointer = { x: 613, y: 287 };
    let view: ViewState = { zoom: 1, scroll: { x: 0, y: 0 } };
    const before = screenToPlan(pointer, { x: 0, y: 0 }, 1, fit);
    for (const delta of [-120, -120, -8, -3, -240, 120, -40]) {
      view = zoomAt(view, pointer, view.zoom * wheelZoomFactor(delta), container);
    }
    expect(view.zoom).toBeGreaterThan(1);
    const stagePos = { x: -view.scroll.x, y: -view.scroll.y };
    const after = planToScreen(before, stagePos, view.zoom, fit);
    expect(Math.abs(after.x - pointer.x)).toBeLessThan(1);
    expect(Math.abs(after.y - pointer.y)).toBeLessThan(1);
  });

  it('clamps the zoom to the range', () => {
    expect(zoomAt(start, { x: 0, y: 0 }, 50, container).zoom).toBe(ZOOM_MAX);
    expect(zoomAt(start, { x: 0, y: 0 }, 0.2, container).zoom).toBe(ZOOM_MIN);
  });

  it('returns the scroll to the origin at the minimum zoom', () => {
    expect(zoomAt(start, { x: 900, y: 600 }, 1, container)).toEqual({ zoom: 1, scroll: { x: 0, y: 0 } });
  });

  it('clamps the scroll to the content', () => {
    const corner = zoomAt({ zoom: 4, scroll: { x: 3000, y: 2100 } }, { x: 0, y: 0 }, 2, container);
    expect(corner.scroll).toEqual({ x: 1000, y: 700 });
    const origin = zoomAt({ zoom: 4, scroll: { x: 0, y: 0 } }, { x: 1000, y: 700 }, 2, container);
    expect(origin.scroll).toEqual({ x: 0, y: 0 });
  });

  it('uses the visible size, smaller when there are scrollbars, for the upper limit', () => {
    const next = zoomAt({ zoom: 4, scroll: { x: 3017, y: 2117 } }, { x: 0, y: 0 }, 2, container, {
      width: 983,
      height: 683,
    });
    expect(next.scroll).toEqual({ x: 1017, y: 717 });
  });

  it('leaves the view untouched when the zoom is already at the limit', () => {
    const top: ViewState = { zoom: ZOOM_MAX, scroll: { x: 500, y: 400 } };
    expect(zoomAt(top, { x: 10, y: 10 }, ZOOM_MAX * 1.1, container)).toEqual(top);
  });
});

describe('zoomPercent', () => {
  it('rounds to a whole percentage', () => {
    expect(zoomPercent(1)).toBe(100);
    expect(zoomPercent(1.1 * 1.1)).toBe(121);
    expect(zoomPercent(20)).toBe(2000);
  });
});

describe('refitZoom and refitScroll', () => {
  const image = { width: 7200, height: 4800 };
  const wide = { width: 1400, height: 700 };
  const narrow = { width: 700, height: 700 };

  it('stays fitted at the minimum zoom, whatever the new size', () => {
    const before = fitPlan(wide, image);
    const after = fitPlan(narrow, image);
    expect(refitZoom(1, before, after)).toBe(ZOOM_MIN);
    const view = { zoom: 1, scroll: { x: 0, y: 0 } };
    expect(refitScroll(view, { fit: before, visible: wide }, 1, { fit: after, container: narrow, visible: narrow })).toEqual({
      x: 0,
      y: 0,
    });
  });

  it('keeps a zoomed view: the sheet keeps its size on screen and the centre stays the centre', () => {
    const before = fitPlan(narrow, image);
    const after = fitPlan(wide, image);
    const view: ViewState = { zoom: 4, scroll: { x: 900, y: 1100 } };
    const zoom = refitZoom(view.zoom, before, after);
    expect(zoom * after.width).toBeCloseTo(view.zoom * before.width, 9);
    const scroll = refitScroll(view, { fit: before, visible: narrow }, zoom, { fit: after, container: wide, visible: wide });
    const centreBefore = screenToPlan({ x: 350, y: 350 }, { x: -view.scroll.x, y: -view.scroll.y }, view.zoom, before);
    const centreAfter = screenToPlan({ x: 700, y: 350 }, { x: -scroll.x, y: -scroll.y }, zoom, after);
    expect(centreAfter.x).toBeCloseTo(centreBefore.x, 9);
    expect(centreAfter.y).toBeCloseTo(centreBefore.y, 9);
  });

  it('falls back to the fitted view when the kept size would be below 100 %', () => {
    const before = fitPlan(narrow, image);
    const after = fitPlan(wide, image);
    const zoom = refitZoom(1.05, before, after);
    expect(zoom).toBe(ZOOM_MIN);
    const view = { zoom: 1.05, scroll: { x: 20, y: 20 } };
    expect(refitScroll(view, { fit: before, visible: narrow }, zoom, { fit: after, container: wide, visible: wide })).toEqual({
      x: 0,
      y: 0,
    });
  });

  it('keeps the scroll inside the new content', () => {
    const before = fitPlan(wide, image);
    const after = fitPlan(narrow, image);
    const view: ViewState = { zoom: 20, scroll: { x: 1400 * 20 - 1400, y: 700 * 20 - 700 } };
    const zoom = refitZoom(view.zoom, before, after);
    expect(zoom).toBe(ZOOM_MAX);
    const scroll = refitScroll(view, { fit: before, visible: wide }, zoom, { fit: after, container: narrow, visible: narrow });
    expect(scroll.x).toBeGreaterThanOrEqual(0);
    expect(scroll.x).toBeLessThanOrEqual(700 * zoom - 700);
    expect(scroll.y).toBeLessThanOrEqual(700 * zoom - 700);
  });
});
