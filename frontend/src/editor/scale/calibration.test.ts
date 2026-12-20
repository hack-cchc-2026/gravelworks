// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  calibratedRequest,
  calibrateScale,
  canCalibrate,
  distanceProblem,
  inchesTooLarge,
  knownFeet,
  pixelDistance,
} from './calibration';

/** 2000 × 1000 px at 200 dpi: x from 0.25 to 0.75 is exactly 1000 px. */
const page = { width_px: 2000, height_px: 1000, dpi: 200 };
const thousandPx = [
  { x: 0.25, y: 0.5 },
  { x: 0.75, y: 0.5 },
];

const ft = (feet: string, inches = '') => knownFeet({ unit: 'ft', feet, inches });
const m = (meters: string) => knownFeet({ unit: 'm', meters });

describe('pixelDistance', () => {
  it('measures in pixels of the original image, each axis with its own size', () => {
    expect(pixelDistance(thousandPx[0], thousandPx[1], page)).toBe(1000);
    // 0.3 of the width and 0.4 of the height: 600 px and 400 px.
    expect(pixelDistance({ x: 0, y: 0 }, { x: 0.3, y: 0.4 }, page)).toBeCloseTo(Math.hypot(600, 400), 9);
  });
});

describe('knownFeet', () => {
  it('reads feet and inches: 10 ft 6 in is 10.5 ft', () => {
    expect(ft('10', '6')).toBe(10.5);
    expect(ft('20', '0')).toBe(20);
    expect(ft('20')).toBe(20);
    expect(ft('', '6')).toBe(0.5);
  });

  it('reads metres with a comma or a dot', () => {
    expect(m('3,048')).toBeCloseTo(10, 12);
    expect(m('12.7')).toBeCloseTo(12.7 / 0.3048, 12);
  });

  it('is null for an empty, negative, zero or non-numeric distance, or 12 inches or more', () => {
    expect(ft('', '')).toBeNull();
    expect(ft('0', '0')).toBeNull();
    expect(ft('-1')).toBeNull();
    expect(ft('3', '-1')).toBeNull();
    expect(ft('3', '12')).toBeNull();
    expect(ft('abc')).toBeNull();
    expect(m('')).toBeNull();
    expect(m('0')).toBeNull();
    expect(m('-2')).toBeNull();
    expect(m('2 m')).toBeNull();
  });

  it('says when the inches are 12 or more', () => {
    expect(inchesTooLarge({ unit: 'ft', feet: '3', inches: '12' })).toBe(true);
    expect(inchesTooLarge({ unit: 'ft', feet: '3', inches: '11,5' })).toBe(false);
    expect(inchesTooLarge({ unit: 'm', meters: '12' })).toBe(false);
  });
});

describe('distanceProblem', () => {
  it('says nothing while the field is empty or valid', () => {
    expect(distanceProblem({ unit: 'm', meters: '' })).toBeNull();
    expect(distanceProblem({ unit: 'm', meters: '2,5' })).toBeNull();
    expect(distanceProblem({ unit: 'ft', feet: '', inches: '' })).toBeNull();
    expect(distanceProblem({ unit: 'ft', feet: '10', inches: '6' })).toBeNull();
  });

  it('flags text that is not a measure greater than 0', () => {
    expect(distanceProblem({ unit: 'm', meters: 'abc' })).toBe('invalid');
    expect(distanceProblem({ unit: 'm', meters: '0' })).toBe('invalid');
    expect(distanceProblem({ unit: 'm', meters: '-3' })).toBe('invalid');
    expect(distanceProblem({ unit: 'ft', feet: '0', inches: '' })).toBe('invalid');
    expect(distanceProblem({ unit: 'ft', feet: 'x', inches: '2' })).toBe('invalid');
  });

  it('flags 12 inches or more on their own', () => {
    expect(distanceProblem({ unit: 'ft', feet: '3', inches: '12' })).toBe('inches');
  });
});

describe('calibrateScale', () => {
  it('1000 px at 200 dpi over 20 ft is 1/4" = 1\'-0", sent with custom_value null', () => {
    const value = calibrateScale(thousandPx, page, ft('20', '0'));
    expect(value).toBe(0.25);
    expect(calibratedRequest(value!)).toEqual({ value: 0.25, custom_value: null, source: 'calibrated' });
  });

  it('the same line over 21 ft is ≈ 0.238095, sent with its custom_value', () => {
    const value = calibrateScale(thousandPx, page, ft('21'));
    expect(value).toBeCloseTo(0.238095, 6);
    const request = calibratedRequest(value!);
    expect(request.source).toBe('calibrated');
    expect(request.value).toBe(value);
    expect(request.custom_value).toBe(value);
  });

  it('a metric distance on a 1:100 drawing gives 12/100 = 0.12', () => {
    // 1000 px at 200 dpi are 5 in of paper; at 1:100 that is 500 in = 12.7 m.
    const value = calibrateScale(thousandPx, page, m('12,7'));
    expect(value).toBeCloseTo(0.12, 12);
    expect(calibratedRequest(value!)).toEqual({ value: 12 / 100, custom_value: null, source: 'calibrated' });
  });

  it('sends the exact preset value when the result is within the tolerance of one', () => {
    const almost = 0.25 * (1 + 1e-12);
    expect(calibratedRequest(almost)).toEqual({ value: 0.25, custom_value: null, source: 'calibrated' });
  });

  it('is null with fewer than 2 points, the same point twice, no distance, or a page without size or dpi', () => {
    expect(calibrateScale([thousandPx[0]], page, 20)).toBeNull();
    expect(calibrateScale([thousandPx[0], thousandPx[0]], page, 20)).toBeNull();
    expect(calibrateScale(thousandPx, page, null)).toBeNull();
    expect(calibrateScale(thousandPx, page, 0)).toBeNull();
    expect(calibrateScale(thousandPx, { ...page, dpi: null }, 20)).toBeNull();
    expect(calibrateScale(thousandPx, { ...page, width_px: null }, 20)).toBeNull();
  });

  it('knows when a page cannot be calibrated', () => {
    expect(canCalibrate(page)).toBe(true);
    expect(canCalibrate({ ...page, dpi: 0 })).toBe(false);
    expect(canCalibrate({ ...page, height_px: null })).toBe(false);
  });
});
