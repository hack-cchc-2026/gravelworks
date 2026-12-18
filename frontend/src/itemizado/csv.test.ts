import { describe, expect, it } from 'vitest';
import { buildCsv, csvField, itemizadoFileName } from './csv';
import { buildRows } from './rows';
import { CIELO, CONDITIONS, MURO_LM, MURO_SM, PAGES, TAKEOFFS, TOTALS } from './testData';

const rows = buildRows({ conditions: CONDITIONS, totals: TOTALS, pages: PAGES, takeoffs: new Map(Object.entries(TAKEOFFS)) });
const prices = { [MURO_LM]: 1500, [MURO_SM]: 20000, [CIELO]: 500 };

describe('buildCsv', () => {
  const text = buildCsv({ rows, prices, currency: 'CLP' });
  const lines = text.split('\r\n');

  it('starts with the UTF-8 BOM and ends with a line break', () => {
    expect(text.charCodeAt(0)).toBe(0xfeff);
    expect(text.endsWith('\r\n')).toBe(true);
  });

  it('has the header with ; as separator and the currency in the money columns', () => {
    expect(lines[0]).toBe('\uFEFFPartida;Medida;Tipo;Unidad;Cantidad;Hojas;Precio unitario ($);Subtotal ($);Estado');
  });

  it('writes one line per row with its price, subtotal and status', () => {
    expect(lines[1]).toBe('Muro perimetral;Largo;Lineal;m;100;A-101;1500;150000;');
    expect(lines[2]).toBe('Muro perimetral;Superficie (una cara);Lineal;m²;250;A-101;20000;5000000;');
    expect(lines[3]).toBe('Radier;Área (sin descontar huecos);Área;m²;40,50;A-101;;;Sin precio');
  });

  it('marks the pending row, keeps its price and leaves its subtotal empty', () => {
    expect(lines[4]).toBe('Cielo;Área (sin descontar huecos);Área;m²;;;500;;Pendiente: Falta fijar la escala en A-102');
  });

  it('closes with the direct cost and the pending notice', () => {
    expect(lines[5]).toBe('Costo directo;;;;;;;5150000;');
    expect(lines[6]).toBe('El costo directo no incluye 1 fila pendiente.');
  });

  it('writes UF with two decimals and a decimal comma', () => {
    const uf = buildCsv({ rows, prices: { [MURO_LM]: 0.25 }, currency: 'UF' }).split('\r\n');
    expect(uf[0]).toContain('Precio unitario (UF);Subtotal (UF)');
    expect(uf[1]).toBe('Muro perimetral;Largo;Lineal;m;100;A-101;0,25;25,00;');
    expect(uf[5]).toBe('Costo directo;;;;;;;25,00;');
  });

  it('has no pending notice when nothing is pending', () => {
    const complete = buildCsv({ rows: rows.filter((r) => r.pending === null), prices: {}, currency: 'CLP' });
    expect(complete).not.toContain('pendiente');
  });
});

describe('csvField', () => {
  it('quotes separators, quotes and line breaks', () => {
    expect(csvField('a;b')).toBe('"a;b"');
    expect(csvField('di "hola"')).toBe('"di ""hola"""');
    expect(csvField('a\nb')).toBe('"a\nb"');
    expect(csvField('simple')).toBe('simple');
  });

  it('defuses text that Excel would run as a formula', () => {
    expect(csvField('=SUM(A1)')).toBe("'=SUM(A1)");
    expect(csvField('@cmd')).toBe("'@cmd");
  });
});

describe('itemizadoFileName', () => {
  it('uses the slug of the project', () => {
    expect(itemizadoFileName('Sede vecinal Pudahuel')).toBe('sede-vecinal-pudahuel-itemizado.csv');
    expect(itemizadoFileName(undefined)).toBe('proyecto-itemizado.csv');
  });
});
