import { describe, expect, it } from 'vitest';
import { FIT_BOTTOM, FIT_LEFT, FIT_RIGHT, FIT_TOP, fitPlan } from './fit';

describe('fitPlan', () => {
  it('keeps clear the plan rail and a small margin on the other edges', () => {
    expect(FIT_RIGHT).toBe(72); // rail at 24 from the edge, 40 wide, 8 beside it
    expect(FIT_LEFT).toBe(36); // the panel's edge tab, 28 wide, 8 beside it
    expect(FIT_TOP).toBe(16);
    expect(FIT_BOTTOM).toBe(16);
  });

  it('fits a height-limited sheet between the top and bottom margins, centred across', () => {
    const fit = fitPlan({ width: 1440, height: 900 }, { width: 7200, height: 4800 });
    expect(fit.height).toBeCloseTo(900 - FIT_TOP - FIT_BOTTOM, 6);
    expect(fit.width).toBeCloseTo(1302, 6);
    expect(fit.offset.y).toBeCloseTo(FIT_TOP, 6);
    expect(fit.offset.x).toBeCloseTo(FIT_LEFT + (1440 - FIT_LEFT - FIT_RIGHT - 1302) / 2, 6);
  });

  it('fits a width-limited sheet between the left margin and the plan rail, centred in the free band', () => {
    const fit = fitPlan({ width: 800, height: 900 }, { width: 7200, height: 4800 });
    expect(fit.width).toBeCloseTo(800 - FIT_LEFT - FIT_RIGHT, 6);
    expect(fit.height).toBeCloseTo((800 - FIT_LEFT - FIT_RIGHT) / 1.5, 6);
    expect(fit.offset.x).toBeCloseTo(FIT_LEFT, 6);
    expect(fit.offset.x + fit.width).toBeCloseTo(800 - FIT_RIGHT, 6); // never under the rail
    expect(fit.offset.y).toBeCloseTo(FIT_TOP + (900 - FIT_TOP - FIT_BOTTOM - fit.height) / 2, 6);
  });

  it('gives the sample sheet more of the 912 × 593 canvas than the old 64 px margins did', () => {
    const fit = fitPlan({ width: 912, height: 593 }, { width: 7200, height: 4800 });
    expect(fit.width).toBeCloseTo(804, 6); // was 697.5
    expect(fit.height).toBeCloseTo(804 / 1.5, 6); // was 465
    expect(fit.offset.x).toBeGreaterThanOrEqual(FIT_LEFT);
    expect(fit.offset.x + fit.width).toBeLessThanOrEqual(912 - FIT_RIGHT);
    expect(fit.offset.y).toBeGreaterThanOrEqual(FIT_TOP);
    expect(fit.offset.y + fit.height).toBeLessThanOrEqual(593 - FIT_BOTTOM + 1e-9);
  });

  it('keeps the proportions of the image', () => {
    const fit = fitPlan({ width: 980, height: 700 }, { width: 7000, height: 5000 });
    expect(fit.width / fit.height).toBeCloseTo(7000 / 5000, 9);
  });

  it('does not fail when the container leaves no room for the margins', () => {
    for (const height of [FIT_TOP + FIT_BOTTOM, 20, 1, 0]) {
      const fit = fitPlan({ width: 800, height }, { width: 7200, height: 4800 });
      expect(fit.height).toBeCloseTo(1, 6);
      expect(fit.width).toBeCloseTo(1.5, 6);
      expect(Number.isFinite(fit.offset.x)).toBe(true);
      expect(Number.isFinite(fit.offset.y)).toBe(true);
    }
    const narrow = fitPlan({ width: 20, height: 600 }, { width: 7200, height: 4800 });
    expect(narrow.width).toBeCloseTo(1, 6);
    expect(Number.isFinite(narrow.offset.x)).toBe(true);
  });

  it('returns an empty rectangle, never NaN, for an image or a container without size', () => {
    for (const fit of [
      fitPlan({ width: 800, height: 600 }, { width: 0, height: 0 }),
      fitPlan({ width: 0, height: 600 }, { width: 7200, height: 4800 }),
    ]) {
      expect(fit.width).toBe(0);
      expect(fit.height).toBe(0);
      expect(Number.isFinite(fit.offset.x)).toBe(true);
      expect(Number.isFinite(fit.offset.y)).toBe(true);
    }
  });
});
