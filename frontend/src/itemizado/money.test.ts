// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  CURRENCIES,
  CURRENCY_DECIMALS,
  CURRENCY_LABEL,
  DEFAULT_CURRENCY,
  formatAmount,
  formatMoney,
  isCurrency,
  parsePrice,
  priceToText,
} from './money';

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

describe('formatMoney, edges', () => {
  it('writes a negative amount with its sign', () => {
    expect(formatMoney(-1500, 'CLP')).toBe('$-1.500');
    expect(formatAmount(-0.5, 'UF')).toBe('-0,50');
  });

  it('rounds half up and keeps UF at two decimals even for whole numbers', () => {
    expect(formatMoney(0.5, 'CLP')).toBe('$1');
    expect(formatMoney(10, 'UF')).toBe('UF 10,00');
    expect(formatMoney(1234567.891, 'UF')).toBe('UF 1.234.567,89');
  });

  it('declares the decimals and labels of each currency', () => {
    expect(CURRENCIES).toEqual(['CLP', 'UF']);
    expect(DEFAULT_CURRENCY).toBe('CLP');
    expect(CURRENCY_DECIMALS).toEqual({ CLP: 0, UF: 2 });
    expect(CURRENCY_LABEL).toEqual({ CLP: '$', UF: 'UF' });
  });
});

describe('isCurrency', () => {
  it('accepts only the two known codes, in capitals', () => {
    expect(isCurrency('CLP')).toBe(true);
    expect(isCurrency('UF')).toBe(true);
    for (const value of ['clp', 'uf', 'USD', '', null, undefined, 1, {}]) expect(isCurrency(value), String(value)).toBe(false);
  });
});

describe('parsePrice, edges', () => {
  it('strips the currency mark before the number, with or without a space', () => {
    expect(parsePrice('$1.500')).toEqual({ ok: true, value: 1500 });
    expect(parsePrice('UF 0,25')).toEqual({ ok: true, value: 0.25 });
    expect(parsePrice('uf0,25')).toEqual({ ok: true, value: 0.25 });
  });

  it('a mark with no number is no price', () => {
    expect(parsePrice('$')).toEqual({ ok: true, value: null });
  });

  it('reads a dot as a decimal point unless it groups thousands', () => {
    expect(parsePrice('0.500')).toEqual({ ok: true, value: 500 });
    expect(parsePrice('12.34')).toEqual({ ok: true, value: 12.34 });
    expect(parsePrice('1.234')).toEqual({ ok: true, value: 1234 });
  });

  it('with a comma, every dot is a thousands separator', () => {
    expect(parsePrice('1.234.567,89')).toEqual({ ok: true, value: 1234567.89 });
    expect(parsePrice('1.5,5')).toEqual({ ok: true, value: 15.5 });
  });

  it('rejects stray separators and signs', () => {
    for (const text of ['.5', '5.', '1.500.5', '+5', '1 000,5,5', '--1']) expect(parsePrice(text), text).toEqual({ ok: false });
  });

  it('ignores spaces inside the number', () => {
    expect(parsePrice('1 500')).toEqual({ ok: true, value: 1500 });
  });
});

describe('priceToText, edges', () => {
  it('keeps up to six decimals and drops the rest', () => {
    expect(priceToText(0.1234567)).toBe('0,123457');
    expect(priceToText(0)).toBe('0');
  });
});
