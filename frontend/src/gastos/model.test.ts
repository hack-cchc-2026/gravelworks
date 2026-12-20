// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { summarizeOffer, DEFAULT_PERCENTAGES } from '../presupuesto/summary';
import { addRow, loadTemplate, patchRow, removeRow, setUseDetail } from './actions';
import { computeGastos, detailedGgPercent, EMPTY_GASTOS, gastosProgress, rowAmount, type GastoRow, type GastosState } from './model';
import { readGastos } from './store';
import { GASTOS_TEMPLATE, templateRows } from './template';

const row = (patch: Partial<GastoRow> & Pick<GastoRow, 'id'>): GastoRow => ({
  group: 'personal',
  name: patch.id,
  quantity: 1,
  unit: 'mes',
  months: 1,
  price: null,
  example: false,
  ...patch,
});

// Direct cost 655.000. Per month: 1 × 2 months × 50.000 = 100.000. Global: 30.000. Percentage: 2 % of 655.000 = 13.100.
const MES = row({ id: 'mes', months: 2, price: 50_000 });
const GL = row({ id: 'gl', group: 'faenas', unit: 'gl', quantity: 1, months: 0, price: 30_000 });
const PCT = row({ id: 'pct', group: 'garantias', unit: '%', months: 0, price: 2 });

describe('rowAmount', () => {
  it('multiplies quantity, months and price for a row per month', () => {
    expect(rowAmount({ ...MES, quantity: 2 }, 655_000, 'CLP')).toBe(200_000);
  });

  it('ignores the months of a lump sum and takes the quantity', () => {
    expect(rowAmount({ ...GL, quantity: 3, months: 9 }, 655_000, 'CLP')).toBe(90_000);
  });

  it('takes a percentage from the direct cost, never from the total', () => {
    expect(rowAmount(PCT, 655_000, 'CLP')).toBe(13_100);
    expect(rowAmount({ ...PCT, price: 0.5 }, 1_000_000, 'CLP')).toBe(5_000);
  });

  it('has no amount without a price, and a percentage has none without a direct cost', () => {
    expect(rowAmount({ ...MES, price: null }, 655_000, 'CLP')).toBeNull();
    expect(rowAmount(PCT, 0, 'CLP')).toBeNull();
    // A price of zero is a price: it counts as zero, not as missing.
    expect(rowAmount({ ...MES, price: 0 }, 655_000, 'CLP')).toBe(0);
  });
});

describe('computeGastos', () => {
  it('adds the rows and gives the share of the direct cost', () => {
    const totals = computeGastos([MES, GL, PCT], 655_000, 'CLP');
    expect(totals.total).toBe(143_100);
    expect(totals.percent).toBeCloseTo((143_100 / 655_000) * 100, 10);
    expect(totals.partial).toBe(false);
    expect(totals.byGroup.map((entry) => [entry.group, entry.total])).toEqual([
      ['personal', 100_000],
      ['faenas', 30_000],
      ['garantias', 13_100],
    ]);
  });

  it('is partial while some row has no price, and leaves that row out instead of counting it as zero', () => {
    const totals = computeGastos([MES, row({ id: 'sin-precio' })], 655_000, 'CLP');
    expect(totals.total).toBe(100_000);
    expect(totals.partial).toBe(true);
    expect(totals.priced).toBe(1);
    expect(totals.count).toBe(2);
  });

  it('has no percentage without a direct cost or without a priced row', () => {
    expect(computeGastos([MES], 0, 'CLP').percent).toBeNull();
    expect(computeGastos([row({ id: 'a' })], 655_000, 'CLP').percent).toBeNull();
    expect(computeGastos([], 655_000, 'CLP')).toMatchObject({ total: 0, percent: null, partial: false, count: 0 });
  });

  it('works in UF with its decimals', () => {
    const totals = computeGastos([row({ id: 'uf', months: 3, price: 12.345 })], 1000, 'UF');
    expect(totals.total).toBe(37.04);
  });
});

describe('detailedGgPercent and the offer', () => {
  const state: GastosState = { rows: [MES, GL, PCT], useDetail: true };

  it('is null while the switch is off, so the flat percentage stays', () => {
    expect(detailedGgPercent({ ...state, useDetail: false }, 655_000, 'CLP')).toBeNull();
    expect(detailedGgPercent(EMPTY_GASTOS, 655_000, 'CLP')).toBeNull();
  });

  it('is null when it cannot be worked out, so the offer does not take a percentage from nothing', () => {
    expect(detailedGgPercent(state, 0, 'CLP')).toBeNull();
    expect(detailedGgPercent({ rows: [row({ id: 'x' })], useDetail: true }, 655_000, 'CLP')).toBeNull();
  });

  it('makes the gastos generales of the offer the total of the detail', () => {
    const percent = detailedGgPercent(state, 655_000, 'CLP');
    const offer = summarizeOffer(655_000, DEFAULT_PERCENTAGES, 'CLP', percent);
    expect(offer.gg).toBe(143_100);
    // Utilidades 10 % of 655.000 + 143.100 = 79.810; neto 877.910.
    expect(offer.utilidades).toBe(79_810);
    expect(offer.neto).toBe(877_910);
  });

  it('keeps the flat percentage when none is given', () => {
    expect(summarizeOffer(655_000, DEFAULT_PERCENTAGES, 'CLP').gg).toBe(98_250);
    expect(summarizeOffer(655_000, DEFAULT_PERCENTAGES, 'CLP', null).gg).toBe(98_250);
    // A detail of 0 % is a value, not a missing one.
    expect(summarizeOffer(655_000, DEFAULT_PERCENTAGES, 'CLP', 0).gg).toBe(0);
  });
});

describe('gastosProgress', () => {
  it('counts the rows with a price out of all of them, and says it is partial', () => {
    expect(gastosProgress([MES, GL, row({ id: 'a' }), row({ id: 'b' })])).toEqual({ priced: 2, count: 4, partial: true, examples: 0 });
  });

  it('is not partial when every row has a price', () => {
    expect(gastosProgress([MES, GL])).toMatchObject({ priced: 2, count: 2, partial: false });
  });

  it('counts the rows that are still examples', () => {
    expect(gastosProgress([{ ...MES, example: true }, GL]).examples).toBe(1);
  });
});

describe('template', () => {
  let n = 0;
  const makeId = () => `id-${++n}`;

  it('has the groups of a work in Chile: personal, faenas, garantías, ensayos and oficina central', () => {
    const rows = templateRows(makeId);
    expect(new Set(rows.map((r) => r.group))).toEqual(new Set(['personal', 'faenas', 'garantias', 'ensayos', 'oficina']));
    const names = rows.map((r) => r.name).join('|');
    for (const word of ['Administrador de obra', 'Jefe de terreno', 'Prevencionista', 'Bodeguero', 'Jornal de aseo', 'Instalación de faenas', 'Boleta de seriedad', 'Boleta de fiel cumplimiento', 'responsabilidad civil', 'Ensayos', 'oficina central']) {
      expect(names).toContain(word);
    }
  });

  it('marks every row as an example, gives each one its own id and a price', () => {
    const rows = templateRows(makeId);
    expect(rows).toHaveLength(GASTOS_TEMPLATE.length);
    expect(rows.every((r) => r.example && r.price !== null)).toBe(true);
    expect(new Set(rows.map((r) => r.id)).size).toBe(rows.length);
    expect(rows.filter((r) => r.unit === 'mes').every((r) => r.months > 0)).toBe(true);
  });

  it('gives a reasonable share of a direct cost of about 100 million', () => {
    const percent = computeGastos(templateRows(makeId), 104_322_720, 'CLP').percent!;
    expect(percent).toBeGreaterThan(10);
    expect(percent).toBeLessThan(20);
  });

  it('is added after the rows there are, or in place of them', () => {
    const template = templateRows(makeId);
    expect(loadTemplate({ rows: [MES], useDetail: false }, template, 'append').rows).toHaveLength(1 + template.length);
    expect(loadTemplate({ rows: [MES], useDetail: true }, template, 'replace')).toEqual({ rows: template, useDetail: true });
  });
});

describe('actions', () => {
  const state: GastosState = { rows: [{ ...MES, example: true }], useDetail: false };

  it('editing an example row makes it the person own', () => {
    const next = patchRow(state, 'mes', { price: 60_000 });
    expect(next.rows[0]).toMatchObject({ price: 60_000, example: false });
  });

  it('a patch for a row that is not there changes nothing', () => {
    expect(patchRow(state, 'nope', { price: 1 })).toBe(state);
  });

  it('adds a row without a price at the end and removes by id', () => {
    const added = addRow(state, 'ensayos', 'new', 6);
    expect(added.rows.at(-1)).toMatchObject({ id: 'new', group: 'ensayos', price: null, months: 6, example: false });
    expect(removeRow(added, 'new').rows).toHaveLength(1);
  });

  it('turns the switch on and off', () => {
    expect(setUseDetail(state, true).useDetail).toBe(true);
    expect(setUseDetail(state, false)).toBe(state);
  });
});

describe('readGastos', () => {
  it('reads what was saved', () => {
    const saved = JSON.stringify({ useDetail: true, rows: [MES] });
    expect(readGastos(saved)).toEqual({ useDetail: true, rows: [MES] });
  });

  it('drops what is not a row and puts back to a safe value what is wrong', () => {
    const saved = JSON.stringify({
      rows: [{ id: 'ok', group: 'personal', name: 'A', quantity: -3, unit: 'mes', months: 9999, price: 'caro', example: 'si' }, { id: 'x', group: 'otro', name: 'B', unit: 'mes' }, 5, null],
    });
    expect(readGastos(saved)).toEqual({ useDetail: false, rows: [{ id: 'ok', group: 'personal', name: 'A', quantity: 1, unit: 'mes', months: 0, price: null, example: false }] });
  });

  it('is empty without saved text or with broken text', () => {
    expect(readGastos(null)).toEqual(EMPTY_GASTOS);
    expect(readGastos('{no')).toEqual(EMPTY_GASTOS);
  });
});
