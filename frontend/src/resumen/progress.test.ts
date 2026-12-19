import { describe, expect, it } from 'vitest';
import { CONDITIONS, MURO_LM, MURO_SM, PAGES, RADIER, TAKEOFFS } from '../itemizado/testData';
import { buildRows } from '../itemizado/rows';
import { TOTALS } from '../itemizado/testData';
import { licitarProgress, medirProgress, presupuestarProgress, stageBars } from './progress';
import { makeBar, percentOf } from './types';
import type { GestionData } from './sources/gestion';

const takeoffs = new Map(Object.entries(TAKEOFFS));
const rows = buildRows({ conditions: CONDITIONS, totals: TOTALS, pages: PAGES, takeoffs });

describe('makeBar', () => {
  it('has no bar when there is nothing to count: 0 of 0 is not 0 %', () => {
    expect(makeBar(0, 0)).toBeNull();
  });

  it('never goes past the total and rounds down, so 100 % means everything', () => {
    expect(makeBar(9, 3)).toEqual({ done: 3, total: 3 });
    expect(percentOf({ done: 199, total: 200 })).toBe(99);
    expect(percentOf({ done: 1, total: 3 })).toBe(33);
  });
});

describe('medirProgress', () => {
  it('counts the sheets with at least one measurement and the measurements by kind', () => {
    const medir = medirProgress(PAGES, takeoffs, CONDITIONS);
    expect(medir?.sheets).toEqual({ done: 2, total: 2 });
    expect(medir?.byKind).toEqual([
      { kind: 'linear', count: 1 },
      { kind: 'area', count: 2 },
    ]);
  });

  it('leaves out a sheet with no measurement and the kinds that have none', () => {
    const only101 = new Map([['pg-101', { ...TAKEOFFS['pg-101'], shapes: TAKEOFFS['pg-101'].shapes.slice(0, 1) }]]);
    const medir = medirProgress(PAGES, only101, CONDITIONS);
    expect(medir?.sheets).toEqual({ done: 1, total: 2 });
    expect(medir?.byKind).toEqual([{ kind: 'linear', count: 1 }]);
  });

  it('is null with no ready sheets', () => {
    expect(medirProgress([], new Map(), CONDITIONS)).toBeNull();
  });

  it('counts a sheet that has measurements as measured, and one that has none as not', () => {
    const empty = new Map([['pg-101', { ...TAKEOFFS['pg-101'], shapes: [] }]]);
    expect(medirProgress(PAGES, empty, CONDITIONS)?.sheets).toEqual({ done: 0, total: 2 });
  });
});

describe('presupuestarProgress', () => {
  it('counts the partidas with a price and calls the total partial while some are missing', () => {
    const progress = presupuestarProgress(rows, { [MURO_LM]: 15_000 }, 'CLP');
    expect(progress?.priced).toEqual({ done: 1, total: 4 });
    expect(progress?.total).toEqual({ amount: 100 * 15_000, currency: 'CLP', partial: true });
  });

  it('has no total while no row has both a quantity and a price: zero would be false', () => {
    expect(presupuestarProgress(rows, {}, 'CLP')?.total).toBeNull();
  });

  it('is partial while a row cannot be priced yet, even if the others are priced', () => {
    // Cielo is not measured (A-102 has no scale): the other three rows have a price and it is still partial.
    const progress = presupuestarProgress(rows, { [MURO_LM]: 1, [MURO_SM]: 1, [RADIER]: 1 }, 'CLP');
    expect(progress?.priced.done).toBe(3);
    expect(progress?.total?.partial).toBe(true);
  });

  const settings = { gg: 10, utilidades: 10, imprevistos: 0, areaKey: null };

  it('shows the APUs only when there are some', () => {
    expect(presupuestarProgress(rows, {}, 'CLP', { apuRows: 2, settings })?.apuRows).toBe(2);
    expect(presupuestarProgress(rows, {}, 'CLP', { apuRows: 0, settings })?.apuRows).toBeNull();
    expect(presupuestarProgress(rows, {}, 'CLP', null)?.apuRows).toBeNull();
  });

  it('adds the offer with IVA only when the Presupuesto module was used and some row has quantity and price', () => {
    // 100 m x 1.000 = 100.000; +10 % gastos generales = 110.000; +10 % utilidades on that = 121.000; IVA 19 % = 143.990.
    const offer = presupuestarProgress(rows, { [MURO_LM]: 1000 }, 'CLP', { apuRows: 0, settings })?.offer;
    expect(offer).toEqual({ total: 143_990, currency: 'CLP', partial: true });
    expect(presupuestarProgress(rows, { [MURO_LM]: 1000 }, 'CLP', null)?.offer).toBeNull();
    expect(presupuestarProgress(rows, {}, 'CLP', { apuRows: 0, settings })?.offer).toBeNull();
  });

  it('is null without partidas', () => {
    expect(presupuestarProgress([], {}, 'CLP')).toBeNull();
  });
});

const gestion = (estados: string[]): GestionData => ({
  fechas: { cierre: null, consultas: null, respuestas: null, visita: null, boletaVence: null },
  equipo: [],
  boletas: [],
  tareas: estados.map((estado, index) => ({ id: `t${index}`, titulo: `Tarea ${index}`, area: '', responsableId: null, fecha: null, estado, entregado: '' })),
});

describe('licitarProgress', () => {
  const none = { gestion: null, cotizaciones: null, aclaraciones: null, licitacion: null, rows: null, prices: {} };

  it('is null when no module of the stage has anything', () => {
    expect(licitarProgress(none)).toBeNull();
  });

  it('counts the delivered tasks; acknowledging receipt is not delivering', () => {
    const progress = licitarProgress({ ...none, gestion: gestion(['entregada', 'acuso', 'en-curso', 'entregada']) });
    expect(progress?.tareas).toEqual({ done: 2, total: 4 });
  });

  it('counts the items with a price from someone, out of the items asked', () => {
    const cotizaciones = { requests: [{ itemIds: ['a', 'b', 'c'], invitees: [{ status: 'cotizo', confirmBy: null, pricedItemIds: ['a', 'c'] }] }] };
    expect(licitarProgress({ ...none, cotizaciones })?.cotizaciones).toEqual({ done: 2, total: 3 });
  });

  it('shows the open aclaraciones only when some were registered', () => {
    expect(licitarProgress({ ...none, aclaraciones: { total: 3, open: 1 } })?.aclaracionesAbiertas).toBe(1);
    expect(licitarProgress({ ...none, aclaraciones: { total: 0, open: 0 } })).toBeNull();
  });
});

describe('stageBars', () => {
  it('takes one measure per stage and leaves the missing ones out', () => {
    const medir = medirProgress(PAGES, takeoffs, CONDITIONS);
    const bars = stageBars(medir, null, null);
    expect(bars).toEqual({ medir: { done: 2, total: 2 }, presupuestar: null, licitar: null });
  });
});
