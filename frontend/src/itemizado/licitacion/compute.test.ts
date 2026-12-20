// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { ItemRow } from '../rows';
import { CIELO, MURO_LM, RADIER } from '../testData';
import type { TenderRow } from './columns';
import { lineOf, totalsOf, type TenderState } from './compute';
import { buildLicitacionCsv } from './exportCsv';
import { readState } from './store';

const item = (key: string, name: string, uom: string, value: number | null, pending: string | null = null): ItemRow => ({
  key,
  conditionId: key.split('|')[0],
  name,
  color: '#000',
  kind: 'area',
  qkey: key.split('|')[1],
  quantityName: 'Área',
  uom,
  value,
  sheets: [],
  pending,
});

const ITEMS = new Map([
  [RADIER, item(RADIER, 'Radier', 'SM', 40.5)],
  [MURO_LM, item(MURO_LM, 'Muro', 'LM', 100)],
  [CIELO, item(CIELO, 'Cielo', 'SM', null, 'Falta fijar la escala en A-102')],
]);

const tender = (id: string, unit: string, reference: number | null, title = false): TenderRow => ({
  id,
  cells: [id, `Fila ${id}`, unit, reference === null ? '' : String(reference).replace('.', ',')],
  title,
  item: id,
  description: `Fila ${id}`,
  unit,
  reference,
});

const state = (links: TenderState['links'], manualPrices: TenderState['manualPrices'] = {}): TenderState => ({
  headers: ['Ítem', 'Descripción', 'Unidad', 'Cantidad'],
  rows: [tender('1', '', null, true), tender('2', 'm2', 40), tender('3', 'm2', 40.5), tender('4', 'ml', 100), tender('5', 'm2', 10), tender('6', 'm2', null)],
  links,
  manualPrices,
});

describe('lineOf', () => {
  it('takes the quantity and the price of the linked partida', () => {
    const s = state({ '2': { kind: 'row', key: RADIER } });
    const line = lineOf(s.rows[1], s, ITEMS, { [RADIER]: 1000 });
    expect(line).toMatchObject({ quantity: 40.5, price: 1000, subtotal: 40500, unlinked: false, unitMismatch: false });
  });

  it('flags a difference above 10 % of the reference, and not one below it', () => {
    const s = state({ '2': { kind: 'row', key: RADIER }, '3': { kind: 'row', key: RADIER }, '5': { kind: 'row', key: RADIER } });
    expect(lineOf(s.rows[1], s, ITEMS, {})).toMatchObject({ difference: 0.5, bigDifference: false });
    expect(lineOf(s.rows[2], s, ITEMS, {}).bigDifference).toBe(false);
    const big = lineOf(s.rows[4], s, ITEMS, {});
    expect(big).toMatchObject({ difference: 30.5, bigDifference: true });
    expect(big.differenceShare).toBeCloseTo(3.05);
  });

  it('flags a unit that does not match, and a row with no link', () => {
    const s = state({ '4': { kind: 'row', key: RADIER } });
    expect(lineOf(s.rows[3], s, ITEMS, {}).unitMismatch).toBe(true);
    expect(lineOf(s.rows[1], s, ITEMS, {})).toMatchObject({ unlinked: true, quantity: null, subtotal: null });
  });

  it('treats a link to a partida that is gone as no link', () => {
    const s = state({ '2': { kind: 'row', key: 'ya-no-existe' } });
    expect(lineOf(s.rows[1], s, ITEMS, {}).unlinked).toBe(true);
  });

  it('leaves a pending quantity out: nothing is guessed', () => {
    const s = state({ '2': { kind: 'row', key: CIELO } });
    const line = lineOf(s.rows[1], s, ITEMS, { [CIELO]: 500 });
    expect(line).toMatchObject({ quantity: null, subtotal: null, pending: 'Falta fijar la escala en A-102' });
  });

  it('uses the number and the price written by the person for a manual quantity', () => {
    const s = state({ '2': { kind: 'manual', value: 12.5 } }, { '2': 200 });
    expect(lineOf(s.rows[1], s, ITEMS, {})).toMatchObject({ manual: true, quantity: 12.5, price: 200, subtotal: 2500, unitMismatch: false });
  });
});

describe('totalsOf', () => {
  it('adds the subtotals and counts what is missing', () => {
    const s = state({ '2': { kind: 'row', key: RADIER }, '3': { kind: 'manual', value: 2 }, '5': { kind: 'row', key: CIELO } }, { '3': 50 });
    const lines = s.rows.map((row) => lineOf(row, s, ITEMS, { [RADIER]: 100 }));
    expect(totalsOf(lines)).toEqual({ directCost: 4050 + 100, priced: 5, linked: 3, unlinked: 2, incomplete: 1 });
  });
});

describe('buildLicitacionCsv', () => {
  it('writes the original columns in order, then quantity, price and subtotal', () => {
    const s = state({ '2': { kind: 'row', key: RADIER } });
    const lines = s.rows.map((row) => lineOf(row, s, ITEMS, { [RADIER]: 1500 }));
    const csv = buildLicitacionCsv(s, lines, 'CLP');
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv.split('\r\n').slice(0, 4)).toEqual([
      '\uFEFFÍtem;Descripción;Unidad;Cantidad;Cantidad medida;Precio unitario ($);Subtotal ($)',
      '1;Fila 1;;;;;',
      '2;Fila 2;m2;40;40,5;1500;60750',
      '3;Fila 3;m2;40,5;;;',
    ]);
  });

  it('writes a negative difference as a number, not as text', () => {
    const s: TenderState = { ...state({}), headers: ['Ítem', 'Descripción', 'Unidad', 'Ajuste'], rows: [{ ...tender('1', 'm2', null), cells: ['1', 'Fila', 'm2', '-5,5'] }] };
    const lines = s.rows.map((row) => lineOf(row, s, ITEMS, {}));
    expect(buildLicitacionCsv(s, lines, 'CLP')).toContain('1;Fila;m2;-5,5;');
  });

  it('keeps a formula-looking text from running in Excel', () => {
    const s: TenderState = { ...state({}), rows: [{ ...tender('1', 'm2', null), cells: ['1', '=SUMA(A1)', 'm2', ''] }] };
    expect(buildLicitacionCsv(s, [lineOf(s.rows[0], s, ITEMS, {})], 'CLP')).toContain("'=SUMA(A1)");
  });
});

describe('readState', () => {
  it('reads back what was saved and drops a damaged copy', () => {
    const s = state({ '2': { kind: 'row', key: RADIER, auto: true }, '3': { kind: 'manual', value: null } }, { '3': 10 });
    expect(readState(JSON.stringify(s))).toEqual(s);
    expect(readState('{"headers":1}')).toBeNull();
    expect(readState('no es json')).toBeNull();
    expect(readState(null)).toBeNull();
  });
});
