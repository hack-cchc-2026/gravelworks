// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { buildCsv, csvField, itemizadoFileName } from './csv';
import { buildRows, type ItemRow } from './rows';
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

const inline = (overrides: Partial<ItemRow>): ItemRow => ({
  key: 'k',
  conditionId: 'c',
  name: 'Muro',
  color: '#000000',
  kind: 'linear',
  qkey: 'lineLength.LM',
  quantityName: 'Largo',
  uom: 'LM',
  value: 1,
  sheets: [],
  pending: null,
  ...overrides,
});
const csvLines = (rowList: ItemRow[], priceList: Record<string, number>, currency: 'CLP' | 'UF' = 'CLP') =>
  buildCsv({ rows: rowList, prices: priceList, currency }).split('\r\n');

describe('buildCsv, edges', () => {
  it('with no rows it has the header and a direct cost of zero, and no pending notice', () => {
    expect(csvLines([], {})).toEqual([
      '\uFEFFPartida;Medida;Tipo;Unidad;Cantidad;Hojas;Precio unitario ($);Subtotal ($);Estado',
      'Costo directo;;;;;;;0;',
      '',
    ]);
  });

  it('a quantity that was not measured is an empty cell, never a 0', () => {
    const lines = csvLines([inline({ value: null, pending: 'Sin medir' })], { k: 100 });
    expect(lines[1]).toBe('Muro;Largo;Lineal;m;;;100;;Pendiente: Sin medir');
  });

  it('a measured zero is written as 0 with a zero subtotal', () => {
    expect(csvLines([inline({ value: 0 })], { k: 100 })[1]).toBe('Muro;Largo;Lineal;m;0;;100;0;');
  });

  it('a zero price is a price: no "Sin precio" and a zero subtotal', () => {
    expect(csvLines([inline({ value: 5 })], { k: 0 })[1]).toBe('Muro;Largo;Lineal;m;5;;0;0;');
  });

  it('writes a decimal comma and no thousands separator, so Excel reads a number', () => {
    expect(csvLines([inline({ value: 1234.5 })], { k: 2 })[1]).toBe('Muro;Largo;Lineal;m;1234,50;;2;2469;');
  });

  it('writes the sheets of a row joined by a comma, quoted only when needed', () => {
    const lines = csvLines([inline({ sheets: [{ id: '1', name: 'A-101' }, { id: '2', name: 'A-102' }] })], { k: 1 });
    expect(lines[1]).toBe('Muro;Largo;Lineal;m;1;A-101, A-102;1;1;');
  });

  it('quotes names with the separator or quotes and keeps accents', () => {
    const lines = csvLines([inline({ name: 'Muro; "perimetral" ñandú', quantityName: 'Área útil' })], { k: 1 });
    expect(lines[1]).toBe('"Muro; ""perimetral"" ñandú";Área útil;Lineal;m;1;;1;1;');
  });

  it('defuses a partida name that starts like a formula', () => {
    expect(csvLines([inline({ name: '=HYPERLINK("x")' })], { k: 1 })[1]).toMatch(/^"'=HYPERLINK\(""x""\)";/);
  });

  it('a unit it does not know is written as it comes', () => {
    expect(csvLines([inline({ uom: 'XX' })], { k: 1 })[1]).toContain(';XX;');
  });

  it('writes the plural of the pending notice and counts only pending rows', () => {
    const lines = csvLines([inline({ pending: 'a' }), inline({ pending: 'b' }), inline({})], { k: 1 });
    expect(lines.at(-2)).toBe('El costo directo no incluye 2 filas pendientes.');
  });

  it('writes UF prices with the decimal comma', () => {
    expect(csvLines([inline({ value: 3 })], { k: 0.5 }, 'UF')[1]).toBe('Muro;Largo;Lineal;m;3;;0,5;1,50;');
  });

  it('writes the quantity as the table shows it, with the decimals of its unit', () => {
    const row = (uom: string, value: number) => csvLines([inline({ uom, value })], { k: 10 })[1];
    // 127,6 ft shows as 128 and the subtotal is that 128 times the price.
    expect(row('LF', 127.6)).toBe('Muro;Largo;Lineal;ft;128;;10;1280;');
    expect(row('SY', 12.46)).toBe('Muro;Largo;Lineal;yd²;12,5;;10;125;');
    expect(row('EA', 2.4)).toBe('Muro;Largo;Lineal;un;2;;10;20;');
    expect(row('SM', 40.5)).toBe('Muro;Largo;Lineal;m²;40,50;;10;405;');
    expect(row('LM', 1.005)).toBe('Muro;Largo;Lineal;m;1,01;;10;10;');
  });

  it('a quantity that rounds to a whole number is written whole', () => {
    expect(csvLines([inline({ value: 99.999 })], { k: 1 })[1]).toBe('Muro;Largo;Lineal;m;100;;1;100;');
  });

  it('writes a negative quantity, price and subtotal as numbers, not as guarded text', () => {
    expect(csvLines([inline({ value: -5 })], { k: 10 })[1]).toBe('Muro;Largo;Lineal;m;-5;;10;-50;');
    expect(csvLines([inline({ value: 5 })], { k: -2 })[1]).toBe('Muro;Largo;Lineal;m;5;;-2;-10;');
    expect(csvLines([inline({ value: -1.5 })], { k: 2 })[1]).toBe('Muro;Largo;Lineal;m;-1,50;;2;-3;');
    expect(csvLines([inline({ value: -5 })], { k: 10 }).at(-2)).toBe('Costo directo;;;;;;;-50;');
  });

  it('a small negative that rounds to zero is a plain 0, never -0', () => {
    expect(csvLines([inline({ value: -0.001 })], { k: 10 })[1]).toBe('Muro;Largo;Lineal;m;0;;10;0;');
    expect(csvLines([inline({ value: 1 })], { k: -0.3 }, 'CLP')[1]).toBe('Muro;Largo;Lineal;m;1;;-0,3;0;');
  });

  it('still guards the text cells that start like a formula, a sign or a control character', () => {
    for (const name of ['=SUM(A1)', '+1', '-1', '@x', '\tx', '\rx']) {
      const cell = csvLines([inline({ name })], { k: 1 })[1].split(';')[0];
      expect(cell.replace(/^"/, '').startsWith("'"), JSON.stringify(name)).toBe(true);
    }
  });

  it('writes a small price with fixed decimals, never in scientific notation', () => {
    expect(csvLines([inline({ value: 1 })], { k: 0.000001 })[1]).toBe('Muro;Largo;Lineal;m;1;;0,000001;0;');
    expect(csvLines([inline({ value: 1 })], { k: 1e-7 })[1]).not.toMatch(/e-/);
    expect(csvLines([inline({ value: 1 })], { k: 1e-7 })[1]).toBe('Muro;Largo;Lineal;m;1;;0;0;');
  });

  it('writes prices without trailing zeros and with the comma', () => {
    const price = (k: number) => csvLines([inline({ value: 1 })], { k })[1].split(';')[6];
    expect(price(1500)).toBe('1500');
    expect(price(100)).toBe('100');
    expect(price(0)).toBe('0');
    expect(price(0.25)).toBe('0,25');
    expect(price(1234.5)).toBe('1234,5');
    expect(price(0.1 + 0.2)).toBe('0,3');
  });
});

describe('csvField, edges', () => {
  it('leaves an empty text and plain accents alone', () => {
    expect(csvField('')).toBe('');
    expect(csvField('Cañería de cobre')).toBe('Cañería de cobre');
  });

  it('quotes a carriage return and doubles every quote', () => {
    expect(csvField('a\r\nb')).toBe('"a\r\nb"');
    expect(csvField('""')).toBe('""""""');
  });

  it('defuses +, -, tab and carriage return at the start, but not in the middle', () => {
    expect(csvField('+56 9')).toBe("'+56 9");
    expect(csvField('-x')).toBe("'-x");
    expect(csvField('\tx')).toBe("'\tx");
    expect(csvField('a=b')).toBe('a=b');
    expect(csvField('1-2')).toBe('1-2');
  });

  it('defuses first and quotes after, when both apply', () => {
    expect(csvField('=A1;B1')).toBe('"\'=A1;B1"');
  });

  it('does not defuse a comma, a space or a dot in front', () => {
    expect(csvField(' =x')).toBe(' =x');
    expect(csvField('.5')).toBe('.5');
  });
});
