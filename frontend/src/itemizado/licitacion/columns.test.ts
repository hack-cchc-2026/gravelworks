// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { buildTenderRows, canonicalUnit, columnNames, guessColumns, looksLikeHeader } from './columns';

const WITH_HEADER = [
  ['Ítem', 'Descripción', 'Unidad', 'Cantidad referencial'],
  ['1', 'OBRA GRUESA', '', ''],
  ['1.1', 'Radier e=10 cm', 'm2', '435,00'],
  ['1.2', 'Pilares', 'un', 'veinte'],
];

describe('guessColumns', () => {
  it('uses the names of the header', () => {
    expect(looksLikeHeader(WITH_HEADER)).toBe(true);
    expect(guessColumns(WITH_HEADER, true)).toEqual({ item: 0, description: 1, unit: 2, quantity: 3 });
  });

  it('uses what the cells hold when there is no header', () => {
    const table = [
      ['1.1', 'Hormigón en muros', 'm3', '120,5'],
      ['1.2', 'Radier e=10 cm', 'm2', '435'],
      ['1.3', 'Pilares de hormigón', 'un', '20'],
    ];
    expect(looksLikeHeader(table)).toBe(false);
    expect(guessColumns(table, false)).toEqual({ item: 0, description: 1, unit: 2, quantity: 3 });
  });

  it('works with the columns in another order', () => {
    const table = [
      ['Partida', 'UM', 'Cant.', 'Nº'],
      ['Radier', 'm2', '435', '1.1'],
    ];
    expect(guessColumns(table, true)).toEqual({ item: 3, description: 0, unit: 1, quantity: 2 });
  });
});

describe('buildTenderRows', () => {
  const map = { item: 0, description: 1, unit: 2, quantity: 3 };

  it('keeps rows with no unit as chapter titles and reads the reference quantity', () => {
    const rows = buildTenderRows(WITH_HEADER, true, map);
    expect(rows.map((row) => [row.id, row.title])).toEqual([
      ['r1', true],
      ['r2', false],
      ['r3', false],
    ]);
    expect(rows[0]).toMatchObject({ item: '1', description: 'OBRA GRUESA' });
    expect(rows[1]).toMatchObject({ unit: 'm2', reference: 435 });
    expect(rows[2].reference).toBeNull();
    expect(rows[1].cells).toEqual(['1.1', 'Radier e=10 cm', 'm2', '435,00']);
  });

  it('skips rows with nothing in them', () => {
    expect(buildTenderRows([['', '', '', ''], ['1.1', 'Radier', 'm2', '']], false, map)).toHaveLength(1);
  });

  it('treats every row as a line to price when there is no unit column', () => {
    const rows = buildTenderRows([['1', 'Radier']], false, { item: 0, description: 1, unit: null, quantity: null });
    expect(rows[0].title).toBe(false);
  });
});

describe('columnNames', () => {
  it('names the columns of a table with no header from what they were mapped to', () => {
    const table = [['1.1', 'Radier', 'm2', '10', 'nota']];
    expect(columnNames(table, false, { item: 0, description: 1, unit: 2, quantity: 3 })).toEqual([
      'Ítem',
      'Descripción',
      'Unidad',
      'Cantidad referencial',
      'Columna 5',
    ]);
  });
});

describe('canonicalUnit', () => {
  it.each([
    ['M2', 'm2'],
    ['m²', 'm2'],
    ['mts2', 'm2'],
    ['ML', 'm'],
    ['c/u', 'un'],
    ['Unidad', 'un'],
    ['m³', 'm3'],
    ['gl', 'gl'],
    ['Partida', 'partida'],
  ])('%s is %s', (text, expected) => expect(canonicalUnit(text)).toBe(expected));
});
