// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { formatQuantity, formatQuantityValue, measurementReasonText, NOT_MEASURED, roundQuantity } from './quantities';

describe('formatQuantity', () => {
  it('writes metric quantities with exactly two decimals and a comma', () => {
    expect(formatQuantity(88.4, 'LM')).toBe('88,40 m');
    expect(formatQuantity(212.156, 'SM')).toBe('212,16 m²');
    expect(formatQuantity(3, 'M3')).toBe('3,00 m³');
    expect(formatQuantity(0, 'LM')).toBe('0,00 m');
  });

  it('groups thousands with a dot', () => {
    expect(formatQuantity(12345.678, 'SM')).toBe('12.345,68 m²');
  });

  it('writes counts as integers', () => {
    expect(formatQuantity(5, 'EA')).toBe('5 un');
    expect(formatQuantity(0, 'EA')).toBe('0 un');
  });

  it('writes imperial quantities as the contract says', () => {
    expect(formatQuantity(12.46, 'SY')).toBe('12,5 yd²');
    expect(formatQuantity(127.6, 'LF')).toBe('128 ft');
    expect(formatQuantity(40.2, 'SF')).toBe('40 ft²');
    expect(formatQuantity(2.4, 'CY')).toBe('2 yd³');
    expect(formatQuantity(18.4, 'IN')).toBe('18 in');
    expect(formatQuantity(18.6, 'IN2')).toBe('19 in²');
  });

  it('never writes a number for a quantity that was not measured', () => {
    expect(formatQuantity(null, 'LM')).toBe('—');
    expect(formatQuantity(null, 'EA')).toBe(NOT_MEASURED);
    expect(formatQuantity(Number.NaN, 'LM')).toBe('—');
  });

  it('never writes a negative zero', () => {
    expect(formatQuantity(-0.001, 'LM')).toBe('0,00 m');
    expect(formatQuantity(-0.004, 'SM')).toBe('0,00 m²');
    expect(formatQuantity(-0, 'M3')).toBe('0,00 m³');
    expect(formatQuantity(-0.4, 'EA')).toBe('0 un');
    expect(formatQuantity(-0.04, 'SY')).toBe('0,0 yd²');
  });

  it('keeps the sign of a quantity that is negative after rounding', () => {
    expect(formatQuantity(-1.5, 'SM')).toBe('-1,50 m²');
    expect(formatQuantity(-0.006, 'SM')).toBe('-0,01 m²');
  });

  it('keeps an unknown unit as it comes', () => {
    expect(formatQuantity(7.4, 'XX')).toBe('7 XX');
  });
});

describe('measurementReasonText', () => {
  it('explains each reason in Spanish', () => {
    expect(measurementReasonText('missing_scale')).toBe('Falta fijar la escala');
    expect(measurementReasonText('missing_dimension')).toBe('Falta una dimensión');
    expect(measurementReasonText('invalid_scale')).toBe('Escala no válida');
    expect(measurementReasonText('invalid_dpi')).toBe('Escala no válida');
    expect(measurementReasonText('invalid_geometry')).toBe('Forma no válida');
  });

  it('falls back to a generic text', () => {
    expect(measurementReasonText('something_new')).toBe('Sin medir');
    expect(measurementReasonText(null)).toBe('Sin medir');
  });
});

describe('formatQuantityValue', () => {
  it('writes the number alone, with comma decimals and dot thousands', () => {
    expect(formatQuantityValue(167.64, 'SM')).toBe('167,64');
    expect(formatQuantityValue(1234567.891, 'LM')).toBe('1.234.567,89');
    expect(formatQuantityValue(1000, 'EA')).toBe('1.000');
  });

  it('shows — for a quantity that was not measured, never a number', () => {
    expect(formatQuantityValue(null, 'LM')).toBe('—');
    expect(formatQuantityValue(Number.NaN, 'SM')).toBe('—');
    expect(formatQuantityValue(Number.POSITIVE_INFINITY, 'M3')).toBe('—');
    expect(formatQuantityValue(Number.NEGATIVE_INFINITY, 'EA')).toBe('—');
  });

  it('a real zero is a zero, not a dash', () => {
    expect(formatQuantityValue(0, 'LM')).toBe('0,00');
    expect(formatQuantityValue(0, 'EA')).toBe('0');
  });

  it('rounds half up in the last decimal it shows', () => {
    expect(formatQuantityValue(0.125, 'LM')).toBe('0,13');
    expect(formatQuantityValue(2.5, 'EA')).toBe('3');
    expect(formatQuantityValue(0.999, 'SM')).toBe('1,00');
  });
});

describe('roundQuantity', () => {
  it('rounds to the decimals the unit shows', () => {
    expect(roundQuantity(212.156, 'SM')).toBe(212.16);
    expect(roundQuantity(12.46, 'SY')).toBe(12.5);
    expect(roundQuantity(127.6, 'LF')).toBe(128);
    expect(roundQuantity(2.4, 'EA')).toBe(2);
  });

  it('keeps an exact value and treats an unknown unit as whole', () => {
    expect(roundQuantity(88.4, 'LM')).toBe(88.4);
    expect(roundQuantity(7.6, 'XX')).toBe(8);
  });

  it('agrees with what formatQuantityValue shows, for values that are not on a tie', () => {
    for (const [value, uom] of [[212.156, 'SM'], [0.004, 'LM'], [99.994, 'M3'], [12.46, 'SY'], [127.6, 'LF']] as const) {
      const shown = formatQuantityValue(value, uom).replace(/\./g, '').replace(',', '.');
      expect(Number(shown), `${value} ${uom}`).toBe(roundQuantity(value, uom));
    }
  });

  it('rounds half away from zero, like the screen: 1.005 is 1.01 and -1.005 is -1.01', () => {
    expect(roundQuantity(1.005, 'LM')).toBe(1.01);
    expect(roundQuantity(2.675, 'SM')).toBe(2.68);
    expect(roundQuantity(-1.005, 'LM')).toBe(-1.01);
    expect(roundQuantity(-2.5, 'EA')).toBe(-3);
    expect(roundQuantity(0.5, 'EA')).toBe(1);
  });

  it('never gives a negative zero', () => {
    expect(Object.is(roundQuantity(-0.001, 'LM'), 0)).toBe(true);
    expect(Object.is(roundQuantity(-0.4, 'EA'), 0)).toBe(true);
  });

  it('always agrees with what formatQuantityValue shows, on ties and everywhere else', () => {
    const values = [1.005, 2.675, 0.125, 0.135, 1.015, 8.345, 1.255, 0.5, 1.5, 2.5, 12.45, 12.35, 127.6, 0, 1e-7, 99999.995, 1234567.895];
    for (const uom of ['LM', 'SM', 'M3', 'SY', 'LF', 'EA', 'XX']) {
      for (const value of [...values, ...values.map((v) => -v)]) {
        const shown = formatQuantityValue(value, uom).replace(/\./g, '').replace(',', '.');
        expect(Number(shown), `${value} ${uom}`).toBe(roundQuantity(value, uom));
      }
    }
  });

  it('a unit named like an Object member is whole, like any unknown unit', () => {
    expect(roundQuantity(7.6, 'constructor')).toBe(8);
    expect(formatQuantityValue(7.6, 'toString')).toBe('8');
  });
});
