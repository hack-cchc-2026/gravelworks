import { describe, expect, it } from 'vitest';
import { formatQuantity, measurementReasonText, NOT_MEASURED } from './quantities';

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
