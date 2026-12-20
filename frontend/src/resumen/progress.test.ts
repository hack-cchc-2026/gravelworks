import { describe, expect, it } from 'vitest';
import type { LiveManifest, RevisionSummary } from '../api/cubicacion';
import type { ItemOut } from '../api/estudio';
import type { BudgetOut } from '../api/propuesta';
import { CONDITIONS, MURO_LM, MURO_SM, PAGES, RADIER, TAKEOFFS } from '../itemizado/testData';
import { buildRows } from '../itemizado/rows';
import { TOTALS } from '../itemizado/testData';
import { licitarProgress, medirProgress, presupuestarProgress, stageBars, studyCubicacionProgress, studyPresupuestarProgress } from './progress';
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

const studyItem = (index: number, extra: Partial<ItemOut['review']> = {}): ItemOut => ({
  id: `item-${index}`,
  position: index,
  code: `1.${index}`,
  description: `Partida ${index}`,
  unit: 'm2',
  review: {
    version: 1,
    method: 'propuesta',
    reason: '',
    reviewer: null,
    created_at: '2026-12-20T12:00:00Z',
    status: 'cubicado',
    quantity: '10',
    scope: null,
    criterion: null,
    formula: null,
    contributions: [],
    missing: [],
    assumptions: [],
    limitations: [],
    observations: [],
    approval: 'aprobado',
    inclusion: 'incluido',
    inclusion_reason: null,
    ...extra,
  },
});

describe('studyCubicacionProgress and studyPresupuestarProgress (INI-108)', () => {
  it('counts quantified and approved study partidas, latest revision and ready DXF drawings', () => {
    const items = [
      studyItem(1, { quantity: '12', approval: 'aprobado' }),
      studyItem(2, { quantity: '5', approval: 'pendiente' }),
      studyItem(3, { quantity: null, status: 'pendiente', approval: 'pendiente' }),
    ];
    const revisions: RevisionSummary[] = [
      { id: 'r1', project_id: 'p-1', revision_number: 1, based_on_revision_id: null, origin: 'agent', created_at: '2026-12-19T10:00:00Z', status: 'completed' },
      { id: 'r2', project_id: 'p-1', revision_number: 2, based_on_revision_id: 'r1', origin: 'agent', created_at: '2026-12-20T10:00:00Z', status: 'completed' },
    ];
    const manifest = {
      state: 'ready',
      documents: [
        { document_id: 'd1', path: 'cad/ARQ.dxf', format: 'dxf', role: 'drawing', tool: 'leer_cad', state: 'ready' },
        { document_id: 'd2', path: '__MACOSX/cad/._ARQ.dxf', format: 'dxf', role: 'drawing', tool: 'leer_cad', state: 'ready' },
      ],
    } as unknown as LiveManifest;

    expect(studyCubicacionProgress(items, revisions, manifest)).toEqual({
      quantified: { done: 2, total: 3 },
      approved: 1,
      latestRevision: { number: 2, status: 'completed' },
      readyDrawings: 1,
    });
    expect(studyCubicacionProgress([], revisions, manifest)).toBeNull();
  });

  it('reads valued study partidas and server totals without recomputing on the client', () => {
    const items = [studyItem(1), studyItem(2), studyItem(3, { inclusion: 'excluido' })];
    const budget: BudgetOut = {
      project_id: 'p-1',
      project_name: 'Obra',
      version: 2,
      currency: 'CLP',
      clp_per_uf: null,
      general_expenses_pct: '20',
      profit_pct: '7',
      vat_pct: '19',
      items: [
        { item: items[0], pricing: null, price: null, unit_price: '10000', subtotal: '100000', issue: null },
        { item: items[1], pricing: null, price: null, unit_price: null, subtotal: null, issue: 'Falta PU' },
        { item: items[2], pricing: null, price: null, unit_price: null, subtotal: null, issue: null },
      ],
      direct_cost: '100000',
      general_expenses: '20000',
      profit: '8400',
      profit_base: '120000',
      net: '128400',
      vat: '24396',
      total: '152796',
      notes: [],
      blockers: [],
    };
    expect(studyPresupuestarProgress(items, budget)).toEqual({
      priced: { done: 1, total: 2 },
      source: 'study',
      total: { amount: 100_000, currency: 'CLP', partial: true },
      apuRows: null,
      offer: { total: 152_796, currency: 'CLP', partial: true },
    });
  });
});
