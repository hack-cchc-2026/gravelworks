import { describe, expect, it } from 'vitest';
import { FIT_EDGE, FIT_TOP, fitPlan } from './fit';

describe('fitPlan', () => {
  it('keeps clear only the toolbar band at the top and a small margin elsewhere', () => {
    expect(FIT_TOP).toBe(64); // toolbar at 16, 40 high, 8 below it
    expect(FIT_EDGE).toBe(16);
  });

  it('fits a height-limited sheet between the toolbar band and the bottom margin, centred across', () => {
    const fit = fitPlan({ width: 1440, height: 900 }, { width: 7200, height: 4800 });
    expect(fit.height).toBeCloseTo(900 - FIT_TOP - FIT_EDGE, 6);
    expect(fit.width).toBeCloseTo(1230, 6);
    expect(fit.offset.y).toBeCloseTo(FIT_TOP, 6);
    expect(fit.offset.x).toBeCloseTo((1440 - 1230) / 2, 6);
  });

  it('fits a width-limited sheet inside the side margins, centred in the free band', () => {
    const fit = fitPlan({ width: 800, height: 900 }, { width: 7200, height: 4800 });
    expect(fit.width).toBeCloseTo(800 - 2 * FIT_EDGE, 6);
    expect(fit.height).toBeCloseTo(768 / 1.5, 6);
    expect(fit.offset.x).toBeCloseTo(FIT_EDGE, 6);
    expect(fit.offset.y).toBeCloseTo(FIT_TOP + (900 - FIT_TOP - FIT_EDGE - 512) / 2, 6);
  });

  it('gives the sample sheet more of the 912 × 593 canvas than the old 64 px margins did', () => {
    const fit = fitPlan({ width: 912, height: 593 }, { width: 7200, height: 4800 });
    expect(fit.height).toBeCloseTo(513, 6); // was 465
    expect(fit.width).toBeCloseTo(769.5, 6); // was 697.5
    expect(fit.offset.y).toBeCloseTo(FIT_TOP, 6);
    // Never under the toolbar, never past the margins.
    expect(fit.offset.x).toBeGreaterThanOrEqual(FIT_EDGE);
    expect(fit.offset.y + fit.height).toBeLessThanOrEqual(593 - FIT_EDGE + 1e-9);
  });

  it('keeps the proportions of the image', () => {
    const fit = fitPlan({ width: 980, height: 700 }, { width: 7000, height: 5000 });
    expect(fit.width / fit.height).toBeCloseTo(7000 / 5000, 9);
  });

  it('does not fail when the container leaves no room for the margins', () => {
    for (const height of [FIT_TOP + FIT_EDGE, 50, 1, 0]) {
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
