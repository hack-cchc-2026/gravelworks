// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { formatPercent, formatSignedMoney, formatSignedQuantity } from './format';

describe('formatSignedQuantity', () => {
  it('writes the sign of a rise and of a fall, and none for zero', () => {
    expect(formatSignedQuantity(4.8, 'LM')).toBe('+4,80');
    expect(formatSignedQuantity(-2, 'EA')).toBe('-2');
    expect(formatSignedQuantity(0, 'LM')).toBe('0,00');
    expect(formatSignedQuantity(0.001, 'LM')).toBe('0,00');
    expect(formatSignedQuantity(null, 'LM')).toBe('—');
  });
});

describe('formatPercent', () => {
  it('uses one decimal and a comma', () => {
    expect(formatPercent(9.178)).toBe('+9,2 %');
    expect(formatPercent(-8.333)).toBe('-8,3 %');
    expect(formatPercent(0)).toBe('0,0 %');
    expect(formatPercent(-0.01)).toBe('0,0 %');
  });
});

describe('formatSignedMoney', () => {
  it('writes the sign before the currency', () => {
    expect(formatSignedMoney(150000, 'CLP')).toBe('+$150.000');
    expect(formatSignedMoney(-150000, 'CLP')).toBe('-$150.000');
    expect(formatSignedMoney(0, 'CLP')).toBe('$0');
    expect(formatSignedMoney(1234.5, 'UF')).toBe('+UF 1.234,50');
  });
});
