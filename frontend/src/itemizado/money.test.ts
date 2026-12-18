import { describe, expect, it } from 'vitest';
import { formatAmount, formatMoney, parsePrice, priceToText } from './money';

describe('formatMoney', () => {
  it('writes pesos without decimals and with a dot for thousands', () => {
    expect(formatMoney(1234567, 'CLP')).toBe('$1.234.567');
    expect(formatMoney(1500.6, 'CLP')).toBe('$1.501');
    expect(formatMoney(0, 'CLP')).toBe('$0');
  });

  it('writes UF with two decimals and a comma', () => {
    expect(formatMoney(1234.5, 'UF')).toBe('UF 1.234,50');
    expect(formatMoney(0.256, 'UF')).toBe('UF 0,26');
  });

  it('formats the bare number too', () => {
    expect(formatAmount(1500, 'CLP')).toBe('1.500');
    expect(formatAmount(1500, 'UF')).toBe('1.500,00');
  });
});

describe('parsePrice', () => {
  it('reads plain, grouped and decimal-comma numbers', () => {
    expect(parsePrice('1500')).toEqual({ ok: true, value: 1500 });
    expect(parsePrice('1.500')).toEqual({ ok: true, value: 1500 });
    expect(parsePrice('1.500.000')).toEqual({ ok: true, value: 1500000 });
    expect(parsePrice('1.500,5')).toEqual({ ok: true, value: 1500.5 });
    expect(parsePrice('0,25')).toEqual({ ok: true, value: 0.25 });
    expect(parsePrice('1.5')).toEqual({ ok: true, value: 1.5 });
    expect(parsePrice(' $ 2.000 ')).toEqual({ ok: true, value: 2000 });
    expect(parsePrice('0')).toEqual({ ok: true, value: 0 });
  });

  it('reads an empty field as no price', () => {
    expect(parsePrice('')).toEqual({ ok: true, value: null });
    expect(parsePrice('   ')).toEqual({ ok: true, value: null });
  });

  it('rejects negatives and anything that is not a number', () => {
    for (const text of ['-1', '-0,5', 'abc', '12abc', '1,2,3', '1e5', 'Infinity', '1..5', ',']) {
      expect(parsePrice(text), text).toEqual({ ok: false });
    }
  });

  it('writes a saved price back the way it is typed', () => {
    expect(priceToText(1500)).toBe('1.500');
    expect(priceToText(0.25)).toBe('0,25');
    expect(parsePrice(priceToText(1234567.5))).toEqual({ ok: true, value: 1234567.5 });
  });
});
