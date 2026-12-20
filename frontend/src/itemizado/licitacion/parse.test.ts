// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { decodeCsvBytes, detectDelimiter, parseQuantity, parseTable } from './parse';

describe('parseTable', () => {
  it('reads cells pasted from Excel, separated by tabs', () => {
    const table = parseTable('1.1\tRadier e=10 cm\tm2\t435,00\r\n1.2\tPilares\tun\t20\r\n');
    expect(table).toEqual([
      ['1.1', 'Radier e=10 cm', 'm2', '435,00'],
      ['1.2', 'Pilares', 'un', '20'],
    ]);
  });

  it('reads a CSV with semicolons, a BOM and decimal commas', () => {
    const table = parseTable('\uFEFFÍtem;Descripción;Unidad;Cantidad\n1.1;Radier, e=10 cm;m2;435,50\n');
    expect(table[0]).toEqual(['Ítem', 'Descripción', 'Unidad', 'Cantidad']);
    expect(table[1]).toEqual(['1.1', 'Radier, e=10 cm', 'm2', '435,50']);
  });

  it('reads a CSV with commas when that is what splits every line the same way', () => {
    expect(detectDelimiter('Item,Descripcion,Unidad\n1,Radier,m2\n2,Muro,m2')).toBe(',');
    expect(parseTable('Item,Descripcion,Unidad\n1,Radier,m2')[1]).toEqual(['1', 'Radier', 'm2']);
  });

  it('prefers the semicolon when commas are only decimals', () => {
    expect(detectDelimiter('1;Radier;m2;1,5\n2;Muro;m2;2,5\n3;Losa;m2;3,5')).toBe(';');
  });

  it('keeps quoted cells whole, with their delimiters, quotes and line breaks', () => {
    const table = parseTable('1;"Muro; ""grueso""\ncon doble línea";m2\n');
    expect(table).toEqual([['1', 'Muro; "grueso"\ncon doble línea', 'm2']]);
  });

  it('drops empty lines and pads short ones to the widest', () => {
    expect(parseTable('a;b;c\n\n;;\nd\n')).toEqual([
      ['a', 'b', 'c'],
      ['d', '', ''],
    ]);
  });

  it('gives no rows for blank text', () => {
    expect(parseTable('  \n\n')).toEqual([]);
  });
});

describe('decodeCsvBytes', () => {
  it('reads UTF-8', () => {
    expect(decodeCsvBytes(new TextEncoder().encode('Descripción').buffer as ArrayBuffer)).toBe('Descripción');
  });

  it('falls back to Windows-1252, which Excel in Spanish writes', () => {
    const bytes = new Uint8Array([0x44, 0x65, 0x73, 0x63, 0x72, 0x69, 0x70, 0x63, 0x69, 0xf3, 0x6e]);
    expect(decodeCsvBytes(bytes.buffer as ArrayBuffer)).toBe('Descripción');
  });
});

describe('parseQuantity', () => {
  it.each([
    ['435,50', 435.5],
    ['1.234,56', 1234.56],
    ['18.500', 18500],
    ['12.5', 12.5],
    ['20', 20],
    [' 7 ', 7],
  ])('reads %s', (text, expected) => expect(parseQuantity(text)).toBe(expected));

  it.each(['', 'abc', '1,2,3', '-4', 'm2'])('does not read "%s"', (text) => expect(parseQuantity(text)).toBeNull());
});
