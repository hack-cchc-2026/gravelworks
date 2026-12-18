import { describe, expect, it } from 'vitest';
import {
  feetInchesToInches,
  formatDecimal,
  inchesToFeetInches,
  inchesToMeters,
  metersToInches,
  parseDecimal,
} from './dimensions';

describe('dimensions', () => {
  it('converts metres to inches and back', () => {
    expect(metersToInches(2.5)).toBeCloseTo(98.4252, 4);
    expect(inchesToMeters(metersToInches(2.5))).toBeCloseTo(2.5, 6);
    expect(inchesToMeters(94.488)).toBeCloseTo(2.4, 4);
  });

  it('rounds what is sent to a millionth of an inch, so a round metric value is a round number of inches', () => {
    expect(metersToInches(0.3048)).toBe(12);
    expect(metersToInches(0.0254)).toBe(1);
    expect(metersToInches(2.54)).toBe(100);
    expect(metersToInches(2.5)).toBe(98.425197);
    expect(metersToInches(0)).toBe(0);
  });

  it('adds feet and inches into inches', () => {
    expect(feetInchesToInches(1, 6)).toBe(18);
    expect(feetInchesToInches(0, 4)).toBe(4);
    expect(feetInchesToInches(3, 0)).toBe(36);
  });

  it('splits inches into feet and inches', () => {
    expect(inchesToFeetInches(18)).toEqual({ feet: 1, inches: 6 });
    expect(inchesToFeetInches(4)).toEqual({ feet: 0, inches: 4 });
    expect(inchesToFeetInches(94.488)).toEqual({ feet: 7, inches: 10.488 });
  });

  it('carries to the next foot when the inches round up to 12', () => {
    expect(inchesToFeetInches(23.9996)).toEqual({ feet: 2, inches: 0 });
    expect(inchesToFeetInches(11.99999)).toEqual({ feet: 1, inches: 0 });
  });

  it('parses decimals written with a comma or a dot', () => {
    expect(parseDecimal('2,5')).toBe(2.5);
    expect(parseDecimal('2.5')).toBe(2.5);
    expect(parseDecimal(' 18 ')).toBe(18);
    expect(parseDecimal('-3')).toBe(-3);
    expect(parseDecimal(',5')).toBe(0.5);
  });

  it('returns null for an empty text and NaN for anything that is not a number', () => {
    expect(parseDecimal('')).toBeNull();
    expect(parseDecimal('   ')).toBeNull();
    expect(parseDecimal('abc')).toBeNaN();
    expect(parseDecimal('1,2,3')).toBeNaN();
    expect(parseDecimal('-')).toBeNaN();
    expect(parseDecimal('1e3')).toBeNaN();
  });

  it('writes a number with a comma and up to three decimals', () => {
    expect(formatDecimal(2.5)).toBe('2,5');
    expect(formatDecimal(2.3999952)).toBe('2,4');
    expect(formatDecimal(0.09999980)).toBe('0,1');
    expect(formatDecimal(18)).toBe('18');
    expect(formatDecimal(1234.5678)).toBe('1234,568');
  });
});
