// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { planSize } from './planSize';

const natural = { naturalWidth: 3600, naturalHeight: 2400 };
const noSize = { naturalWidth: 0, naturalHeight: 0 };

describe('planSize', () => {
  it('uses the size of the page', () => {
    expect(planSize({ width_px: 7200, height_px: 4800 }, natural)).toEqual({ width: 7200, height: 4800 });
  });

  it('falls back to the size of the image when the page has none', () => {
    expect(planSize({ width_px: null, height_px: null }, natural)).toEqual({ width: 3600, height: 2400 });
    expect(planSize({ width_px: 0, height_px: 0 }, natural)).toEqual({ width: 3600, height: 2400 });
  });

  it('does not mix the two sources when the page has only one side', () => {
    expect(planSize({ width_px: 7200, height_px: null }, natural)).toEqual({ width: 3600, height: 2400 });
    expect(planSize({ width_px: 7200, height_px: 0 }, natural)).toEqual({ width: 3600, height: 2400 });
  });

  it('has no size when neither the page nor the image has a width and a height above zero', () => {
    expect(planSize({ width_px: null, height_px: null }, noSize)).toBeNull();
    expect(planSize({ width_px: 0, height_px: 4800 }, noSize)).toBeNull();
    expect(planSize({ width_px: null, height_px: null }, { naturalWidth: 3600, naturalHeight: 0 })).toBeNull();
    expect(planSize({ width_px: -1, height_px: Number.NaN }, noSize)).toBeNull();
  });
});
