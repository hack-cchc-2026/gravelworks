import { describe, expect, it } from 'vitest';
import { fittedToPlan, isInsidePlan, planToFitted, planToScreen, screenToPlan } from './coords';
import type { FitRect } from './fit';

const fit: FitRect = { offset: { x: 100, y: 64 }, width: 800, height: 600 };

describe('screenToPlan', () => {
  it('maps the centre of the fitted plan to 0.5, 0.5 at zoom 1', () => {
    const point = screenToPlan({ x: 500, y: 364 }, { x: 0, y: 0 }, 1, fit);
    expect(point.x).toBeCloseTo(0.5, 12);
    expect(point.y).toBeCloseTo(0.5, 12);
  });

  it('gives the same point at zoom 2 with the stage displaced', () => {
    const point = screenToPlan({ x: 800, y: 628 }, { x: -200, y: -100 }, 2, fit);
    expect(point.x).toBeCloseTo(0.5, 12);
    expect(point.y).toBeCloseTo(0.5, 12);
  });

  it('maps the corners of the fitted plan to 0 and 1', () => {
    expect(screenToPlan({ x: 100, y: 64 }, { x: 0, y: 0 }, 1, fit)).toEqual({ x: 0, y: 0 });
    expect(screenToPlan({ x: 900, y: 664 }, { x: 0, y: 0 }, 1, fit)).toEqual({ x: 1, y: 1 });
  });
});

describe('planToScreen', () => {
  it('is the inverse of screenToPlan', () => {
    const stagePos = { x: -317.5, y: -42.25 };
    const zoom = 3.7;
    const screen = { x: 412.3, y: 288.9 };
    const back = planToScreen(screenToPlan(screen, stagePos, zoom, fit), stagePos, zoom, fit);
    expect(back.x).toBeCloseTo(screen.x, 9);
    expect(back.y).toBeCloseTo(screen.y, 9);
  });

  it('places a normalized point on the stage before the zoom', () => {
    expect(planToScreen({ x: 0.25, y: 1 }, { x: 0, y: 0 }, 1, fit)).toEqual({ x: 300, y: 664 });
  });
});

describe('isInsidePlan', () => {
  it('includes the borders', () => {
    expect(isInsidePlan({ x: 0, y: 0 })).toBe(true);
    expect(isInsidePlan({ x: 1, y: 1 })).toBe(true);
    expect(isInsidePlan({ x: 0.5, y: 1 })).toBe(true);
  });

  it('rejects points outside the image', () => {
    expect(isInsidePlan({ x: -0.0001, y: 0.5 })).toBe(false);
    expect(isInsidePlan({ x: 0.5, y: 1.0001 })).toBe(false);
  });

  it('rejects the result of a plan without size', () => {
    const empty: FitRect = { offset: { x: 0, y: 0 }, width: 0, height: 0 };
    expect(isInsidePlan(screenToPlan({ x: 10, y: 10 }, { x: 0, y: 0 }, 1, empty))).toBe(false);
    expect(isInsidePlan(screenToPlan({ x: 0, y: 0 }, { x: 0, y: 0 }, 1, empty))).toBe(false);
  });
});

describe('fitted plan pixels', () => {
  it('converts between normalized points and pixels of the fitted plan', () => {
    expect(planToFitted({ x: 0.5, y: 0.25 }, fit)).toEqual({ x: 400, y: 150 });
    expect(fittedToPlan({ x: 400, y: 150 }, fit)).toEqual({ x: 0.5, y: 0.25 });
  });
});
