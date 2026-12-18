import { describe, expect, it } from 'vitest';
import { FIT_MARGIN, fitPlan } from './fit';

describe('fitPlan', () => {
  it('fits a height-limited sheet with exactly 64 px above and below, centred', () => {
    const fit = fitPlan({ width: 1440, height: 900 }, { width: 7200, height: 4800 });
    expect(fit.height).toBeCloseTo(900 - 2 * FIT_MARGIN, 6);
    expect(fit.width).toBeCloseTo(1158, 6);
    expect(fit.offset.y).toBeCloseTo(64, 6);
    expect(fit.offset.x).toBeCloseTo(141, 6);
  });

  it('lets a width-limited sheet touch the sides and keeps more than 64 px above and below', () => {
    const fit = fitPlan({ width: 800, height: 900 }, { width: 7200, height: 4800 });
    expect(fit.width).toBeCloseTo(800, 6);
    expect(fit.height).toBeCloseTo(800 / 1.5, 6);
    expect(fit.offset.x).toBeCloseTo(0, 6);
    expect(fit.offset.y).toBeGreaterThan(FIT_MARGIN);
    expect(fit.offset.y).toBeCloseTo((900 - 800 / 1.5) / 2, 6);
  });

  it('keeps the proportions of the image', () => {
    const fit = fitPlan({ width: 980, height: 700 }, { width: 7000, height: 5000 });
    expect(fit.width / fit.height).toBeCloseTo(7000 / 5000, 9);
  });

  it('does not fail when the container is 128 px high or less', () => {
    for (const height of [128, 100, 1, 0]) {
      const fit = fitPlan({ width: 800, height }, { width: 7200, height: 4800 });
      expect(fit.height).toBeCloseTo(1, 6);
      expect(fit.width).toBeCloseTo(1.5, 6);
      expect(Number.isFinite(fit.offset.x)).toBe(true);
      expect(Number.isFinite(fit.offset.y)).toBe(true);
    }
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
