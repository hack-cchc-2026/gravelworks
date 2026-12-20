import { describe, expect, it } from 'vitest';
import { knownScaleIsRisky, paperOf } from './paper';

describe('paper of a sheet', () => {
  it('recognises standard papers in either orientation', () => {
    expect(paperOf({ width_px: 1654, height_px: 2339, dpi: 200 })).toEqual({ widthMm: 210, heightMm: 297, standard: 'A4' });
    expect(paperOf({ width_px: 6622, height_px: 4677, dpi: 200 })?.standard).toBe('A1');
  });

  it('flags a cropped plan, where a known scale gives wrong lengths (Los Boldos ARQ-01: 281 × 122 mm)', () => {
    expect(paperOf({ width_px: 2214, height_px: 960, dpi: 200 })).toEqual({ widthMm: 281, heightMm: 122, standard: null });
    expect(knownScaleIsRisky({ width_px: 2214, height_px: 960, dpi: 200 })).toBe(true);
    expect(knownScaleIsRisky({ width_px: 1654, height_px: 2339, dpi: 200 })).toBe(false);
  });

  it('says nothing when the size is unknown', () => {
    expect(paperOf({ width_px: null, height_px: 960, dpi: 200 })).toBeNull();
    expect(knownScaleIsRisky({ width_px: 2214, height_px: 960, dpi: null })).toBe(false);
  });
});
