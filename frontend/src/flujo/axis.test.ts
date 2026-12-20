// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { axisTicks, compactAmount, niceStep } from './axis';

describe('axis', () => {
  it('picks a round step', () => {
    expect(niceStep(100, 4)).toBe(25);
    expect(niceStep(512_325, 4)).toBe(200_000);
    expect(niceStep(0, 4)).toBe(1);
  });

  it('has 0 and the maximum inside its lines', () => {
    const ticks = axisTicks(0, 512_325);
    expect(ticks[0]).toBe(0);
    expect(ticks.at(-1)!).toBeGreaterThanOrEqual(512_325);
    expect(ticks.length).toBeLessThanOrEqual(8);
  });

  it('keeps 0 as a line when something is negative', () => {
    const ticks = axisTicks(-50, 200);
    expect(ticks).toContain(0);
    expect(ticks[0]).toBeLessThanOrEqual(-50);
  });

  it('writes short amounts', () => {
    expect(compactAmount(1_200_000, 'CLP').replace(/\s/g, ' ')).toBe('$1,2 M');
    expect(compactAmount(0, 'CLP')).toBe('$0');
    expect(compactAmount(1500, 'UF').replace(/\s/g, ' ')).toBe('1,5 K');
  });
});
