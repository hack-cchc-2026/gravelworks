// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  apuTotal,
  apuTotalsByType,
  copyApu,
  followsApu,
  lineSubtotal,
  priceFromApu,
  priceSource,
  roundMoney,
  type Apu,
  type ApuLine,
} from './apu';

const line = (id: string, type: ApuLine['type'], amount: number, price: number): ApuLine => ({ id, type, description: id, unit: 'un', yield: amount, price });

// 1,05 m³ of concrete at 100.000, 80 kg of steel at 1.000 and 14 HH at 5.000: 105.000 + 80.000 + 70.000.
const APU: Apu = { lines: [line('h', 'material', 1.05, 100000), line('a', 'material', 80, 1000), line('mo', 'labor', 14, 5000)] };

describe('roundMoney', () => {
  it('rounds pesos to whole numbers and UF to two decimals, halves up', () => {
    expect(roundMoney(1234.5, 'CLP')).toBe(1235);
    expect(roundMoney(1234.49, 'CLP')).toBe(1234);
    expect(roundMoney(1.005, 'UF')).toBe(1.01);
    expect(roundMoney(0.004, 'UF')).toBe(0);
  });

  it('does not let float noise move a half', () => {
    // 1,005 × 100 is 100,49999999999999 in floating point.
    expect(roundMoney(1.005, 'UF')).toBe(1.01);
    expect(roundMoney(0.1 + 0.2, 'UF')).toBe(0.3);
  });
});

describe('APU', () => {
  it('multiplies the rendimiento by the price of the input', () => {
    expect(lineSubtotal(APU.lines[0], 'CLP')).toBe(105000);
    expect(lineSubtotal(APU.lines[2], 'CLP')).toBe(70000);
  });

  it('rounds each line, so the lines on screen add up to the total by hand', () => {
    const lines = [line('a', 'material', 0.333, 1000), line('b', 'material', 0.333, 1000)];
    expect(lines.map((l) => lineSubtotal(l, 'CLP'))).toEqual([333, 333]);
    expect(apuTotal({ lines }, 'CLP')).toBe(666);
  });

  it('adds the lines into the unit price of the row', () => {
    expect(apuTotal(APU, 'CLP')).toBe(255000);
  });

  it('keeps UF to two decimals', () => {
    expect(apuTotal({ lines: [line('a', 'material', 1.5, 0.25), line('b', 'labor', 2, 0.123)] }, 'UF')).toBe(0.63);
  });

  it('is zero without an APU', () => {
    expect(apuTotal(undefined, 'CLP')).toBe(0);
  });

  it('subtotals each of the four kinds', () => {
    expect(apuTotalsByType(APU, 'CLP')).toEqual({ material: 185000, labor: 70000, equipment: 0, subcontract: 0 });
  });
});

describe('where the price comes from', () => {
  it('is the APU when it adds up to something, otherwise the manual price, otherwise none', () => {
    expect(priceSource(APU, 255000, 'CLP')).toBe('apu');
    expect(priceSource(undefined, 1500, 'CLP')).toBe('manual');
    expect(priceSource({ lines: [line('a', 'labor', 0, 5000)] }, 1500, 'CLP')).toBe('manual');
    expect(priceSource(undefined, undefined, 'CLP')).toBe('none');
  });

  it('tells a price typed by hand from the APU, and an APU that was never applied', () => {
    expect(priceSource(APU, 1, 'CLP')).toBe('diverged');
    expect(priceSource(APU, undefined, 'CLP')).toBe('unapplied');
    expect(priceSource(APU, 255000.2, 'CLP')).toBe('apu');
  });

  it('lets an edit of the APU rewrite the price only when the price was the APU\'s or there was none', () => {
    expect(followsApu(APU, 255000, 'CLP')).toBe(true);
    expect(followsApu(undefined, undefined, 'CLP')).toBe(true);
    expect(followsApu(APU, undefined, 'CLP')).toBe(true);
    expect(followsApu(APU, 1, 'CLP')).toBe(false);
    expect(followsApu(undefined, 1500, 'CLP')).toBe(false);
  });

  it('writes the APU total to the itemizado, never a price of zero', () => {
    expect(priceFromApu(APU, 'CLP')).toBe(255000);
    expect(priceFromApu({ lines: [line('a', 'labor', 0, 5000)] }, 'CLP')).toBeUndefined();
    expect(priceFromApu(undefined, 'CLP')).toBeUndefined();
  });
});

describe('copyApu', () => {
  it('copies the lines with new ids and leaves the original alone', () => {
    let n = 0;
    const copy = copyApu(APU, () => `new-${++n}`);
    expect(copy.lines.map((l) => l.id)).toEqual(['new-1', 'new-2', 'new-3']);
    expect(copy.lines.map((l) => l.price)).toEqual(APU.lines.map((l) => l.price));
    expect(APU.lines[0].id).toBe('h');
  });

  it('keeps where the APU came from', () => {
    const origin = 'Referencia: edificio habitacional, ejemplo';
    expect(copyApu({ ...APU, origin }, () => 'x').origin).toBe(origin);
  });
});
