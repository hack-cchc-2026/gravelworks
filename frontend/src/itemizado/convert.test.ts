import { describe, expect, it } from 'vitest';
import { convertAmount, convertApus, convertPrices, pricedCount } from './convert';

describe('currency conversion', () => {
  it('divides pesos by the UF and multiplies UF back, rounding to what each keeps', () => {
    expect(convertAmount(129_360, 'CLP', 'UF', 39_500)).toBe(3.2749);
    expect(convertAmount(3.2749, 'UF', 'CLP', 39_500)).toBe(129_359);
    expect(convertAmount(500, 'CLP', 'CLP', 39_500)).toBe(500);
  });

  it('converts every price and every APU line, keeping the rest of the line', () => {
    expect(convertPrices({ a: 40_000, b: 0 }, 'CLP', 'UF', 40_000)).toEqual({ a: 1, b: 0 });
    const apus = { r: { origin: 'x', lines: [{ id: '1', type: 'materiales' as const, description: 'H', unit: 'm3', yield: 0.1, price: 80_000 }] } };
    expect(convertApus(apus, 'CLP', 'UF', 40_000)).toEqual({ r: { origin: 'x', lines: [{ ...apus.r.lines[0], price: 2 }] } });
  });

  it('counts unit prices and priced APU lines', () => {
    expect(pricedCount({}, {})).toBe(0);
    expect(pricedCount({ a: 1 }, { r: { lines: [{ id: '1', type: 'materiales', description: '', unit: '', yield: 1, price: 0 }] } })).toBe(1);
  });
});
