// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_PERCENTAGES,
  formatPercent,
  incidence,
  missingRows,
  missingText,
  parsePercent,
  percentToText,
  pricePerArea,
  summarizeOffer,
  totalLabel,
} from './summary';

describe('summarizeOffer', () => {
  it('works out a direct cost of 1.000.000 by hand: GG 15 %, utilidades 10 %, IVA 19 %', () => {
    expect(summarizeOffer(1_000_000, DEFAULT_PERCENTAGES, 'CLP')).toEqual({
      directCost: 1_000_000,
      gg: 150_000,
      utilidades: 115_000, // 10 % of 1.150.000
      imprevistos: 0,
      neto: 1_265_000,
      iva: 240_350,
      total: 1_505_350,
    });
  });

  it('takes imprevistos on the direct cost', () => {
    const offer = summarizeOffer(1_000_000, { gg: 15, utilidades: 10, imprevistos: 2 }, 'CLP');
    expect(offer.imprevistos).toBe(20_000);
    expect(offer.neto).toBe(1_285_000);
    expect(offer.iva).toBe(244_150);
    expect(offer.total).toBe(1_529_150);
  });

  it('rounds each line to whole pesos and adds the rounded lines', () => {
    const offer = summarizeOffer(405_000, DEFAULT_PERCENTAGES, 'CLP');
    expect(offer.gg).toBe(60_750);
    expect(offer.utilidades).toBe(46_575);
    expect(offer.neto).toBe(512_325);
    expect(offer.iva).toBe(97_342); // 97.341,75
    expect(offer.total).toBe(609_667);
    expect(offer.neto + offer.iva).toBe(offer.total);
  });

  it('keeps two decimals in UF', () => {
    const offer = summarizeOffer(100.5, DEFAULT_PERCENTAGES, 'UF');
    expect(offer.gg).toBe(15.08); // 15,075
    expect(offer.utilidades).toBe(11.56); // 10 % of 115,58
    expect(offer.neto).toBe(127.14);
    expect(offer.iva).toBe(24.16);
    expect(offer.total).toBe(151.3);
  });

  it('is all zeros without a direct cost', () => {
    expect(summarizeOffer(0, DEFAULT_PERCENTAGES, 'CLP').total).toBe(0);
  });
});

describe('incidence', () => {
  it('is the share of the direct cost, and nothing when there is no cost or no subtotal', () => {
    expect(incidence(250_000, 1_000_000)).toBe(25);
    expect(incidence(null, 1_000_000)).toBeNull();
    expect(incidence(100, 0)).toBeNull();
    expect(formatPercent(12.34)).toBe('12,3 %');
  });
});

describe('parsePercent', () => {
  it('reads what a person types', () => {
    expect(parsePercent('15')).toEqual({ ok: true, value: 15 });
    expect(parsePercent('7,5')).toEqual({ ok: true, value: 7.5 });
    expect(parsePercent(' 12.5 % ')).toEqual({ ok: true, value: 12.5 });
    expect(parsePercent('0')).toEqual({ ok: true, value: 0 });
  });

  it('refuses what is not a percentage between 0 and 100', () => {
    for (const text of ['', 'abc', '-5', '101', '1,2,3']) expect(parsePercent(text)).toEqual({ ok: false });
  });

  it('writes a stored percentage the way it is typed', () => {
    expect(percentToText(15)).toBe('15');
    expect(percentToText(7.5)).toBe('7,5');
  });
});

describe('pricePerArea', () => {
  it('divides by the area and is nothing without one', () => {
    expect(pricePerArea(1_505_350, 100, 'CLP')).toBe(15_054);
    expect(pricePerArea(1_000, null, 'CLP')).toBeNull();
    expect(pricePerArea(1_000, 0, 'CLP')).toBeNull();
  });
});

describe('rows left out of the total', () => {
  it('counts the pending and the unpriced ones, and the total is partial while any is missing', () => {
    expect(missingRows({ pendingRows: 1, unpricedRows: 2 })).toBe(3);
    expect(totalLabel(3)).toBe('Total parcial');
    expect(totalLabel(0)).toBe('Total');
    expect(missingText(1)).toBe('Falta 1 fila por incluir.');
    expect(missingText(3)).toBe('Faltan 3 filas por incluir.');
    expect(missingText(0)).toBe('');
  });
});
