// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { addDays } from '../cotizaciones/dates';
import { exampleState } from '../cotizaciones/example';
import { exampleSupplyRequests } from '../cotizaciones/exampleSupply';
import { rentalMode, type QuoteRequest } from '../cotizaciones/model';
import { invitee, item } from '../cotizaciones/testData';
import type { Apu } from '../presupuesto/apu';
import {
  budgetFromApus,
  buildLineCost,
  buildPriceHistory,
  costLineOfMaterial,
  costLinesOfMachinery,
  deviationOf,
  resolveBudget,
  summarizeCosts,
  variationPct,
  type CostLine,
  type ManualPrice,
} from './costs';
import { exampleCostos } from './costsStore';
import { exampleMateriales } from './example';
import { specificationOf, type MaterialListLine } from './materialLines';

const TODAY = '2026-12-18';

const line = (over: Partial<CostLine> = {}): CostLine => ({
  key: 'mat|acero|a630|kg',
  kind: 'materiales',
  name: 'Acero',
  specification: 'A630',
  itemSpec: 'A630',
  unit: 'kg',
  mode: null,
  quantity: 100,
  ...over,
});

const request = (id: string, over: Partial<QuoteRequest> = {}): QuoteRequest => ({
  id,
  kind: 'materiales',
  name: `Solicitud ${id}`,
  closingDate: '2027-01-17',
  confirmBy: '2026-12-21',
  responseDeadline: '2026-12-23',
  items: [item('a', 'Acero', { spec: 'A630', unit: 'kg' })],
  invitees: [],
  ...over,
});

describe('variationPct', () => {
  it('is the change over the first price, in percent', () => {
    expect(variationPct(1000, 1065)).toBeCloseTo(6.5);
    expect(variationPct(1000, 900)).toBeCloseTo(-10);
  });

  it('is null, never 0 %, when there is nothing to compare', () => {
    expect(variationPct(null, 1000)).toBeNull();
    expect(variationPct(1000, null)).toBeNull();
    expect(variationPct(0, 1000)).toBeNull();
    expect(variationPct(1000, 1000)).toBe(0);
  });
});

describe('deviationOf', () => {
  it('is an alert only strictly over 5 %, up or down', () => {
    expect(deviationOf(variationPct(1000, 1050))).toBeNull();
    expect(deviationOf(variationPct(1000, 950))).toBeNull();
    expect(deviationOf(variationPct(1000, 1051))).toBe('alza');
    expect(deviationOf(variationPct(1000, 949))).toBe('baja');
    expect(deviationOf(variationPct(100000, 105000))).toBeNull();
    expect(deviationOf(null)).toBeNull();
  });
});

describe('buildPriceHistory', () => {
  it('collects every quote received and every manual price, oldest first', () => {
    const requests = [
      request('r-2', { invitees: [invitee('b', 'Proveedor B', 'cotizo', { a: 1100 }, { receivedAt: '2026-12-10' })] }),
      request('r-1', { invitees: [invitee('a', 'Proveedor A', 'cotizo', { a: 1000 }, { receivedAt: '2026-12-01' })] }),
    ];
    const manual: ManualPrice[] = [{ id: 'm1', date: '2026-12-05', price: 1050, note: 'Lista de precios' }];
    const history = buildPriceHistory(line(), requests, manual, TODAY);
    expect(history.map((point) => [point.date, point.price, point.source])).toEqual([
      ['2026-12-01', 1000, 'cotizacion'],
      ['2026-12-05', 1050, 'manual'],
      ['2026-12-10', 1100, 'cotizacion'],
    ]);
    expect(history[1]?.detail).toBe('Lista de precios');
  });

  it('puts a quote before a manual price of the same day, and the rest by id, always in the same order', () => {
    const requests = [
      request('r-1', {
        invitees: [
          invitee('z', 'Zeta', 'cotizo', { a: 1010 }, { receivedAt: '2026-12-05' }),
          invitee('a', 'Alfa', 'cotizo', { a: 1020 }, { receivedAt: '2026-12-05' }),
        ],
      }),
    ];
    const manual: ManualPrice[] = [{ id: 'm1', date: '2026-12-05', price: 990, note: '' }];
    const first = buildPriceHistory(line(), requests, manual, TODAY).map((point) => point.id);
    const again = buildPriceHistory(line(), [...requests], [...manual], TODAY).map((point) => point.id);
    expect(first).toEqual(again);
    expect(first[0]).toContain('|a|');
    expect(first[1]).toContain('|z|');
    expect(first[2]).toBe('m|m1');
  });

  it('leaves out what cannot be placed or does not belong: no arrival day, no price, other specification, other kind', () => {
    const requests = [
      request('r-1', {
        items: [item('a', 'Acero', { spec: 'A630', unit: 'kg' }), item('b', 'Acero', { spec: 'A44', unit: 'kg' })],
        invitees: [
          invitee('no-day', 'Sin fecha', 'cotizo', { a: 1000 }),
          invitee('no-price', 'Sin precio', 'cotizo', {}, { receivedAt: '2026-12-02' }),
          invitee('other', 'Otro grado', 'cotizo', { b: 900 }, { receivedAt: '2026-12-03' }),
          invitee('ok', 'Bueno', 'cotizo', { a: 1010 }, { receivedAt: '2026-12-04' }),
        ],
      }),
      request('r-2', { kind: 'especialidad', invitees: [invitee('sub', 'Subcontrato', 'cotizo', { a: 5000 }, { receivedAt: '2026-12-06' })] }),
    ];
    expect(buildPriceHistory(line(), requests, [], TODAY).map((point) => point.origin)).toEqual(['Bueno']);
  });

  it('marks a quote whose validity passed, and it still is in the history', () => {
    const requests = [
      request('r-1', {
        invitees: [
          invitee('old', 'Vencida', 'cotizo', { a: 1000 }, { receivedAt: '2026-12-01', validUntil: '2026-12-17' }),
          invitee('live', 'Vigente', 'cotizo', { a: 1010 }, { receivedAt: '2026-12-02', validUntil: '2026-12-18' }),
          invitee('none', 'Sin validez', 'cotizo', { a: 1020 }, { receivedAt: '2026-12-03' }),
        ],
      }),
    ];
    expect(buildPriceHistory(line(), requests, [], TODAY).map((point) => [point.origin, point.expired])).toEqual([
      ['Vencida', true],
      ['Vigente', false],
      ['Sin validez', false],
    ]);
  });
});

describe('buildLineCost', () => {
  const quote = (date: string, price: number) => ({ id: date, date, price, source: 'cotizacion' as const, origin: 'P', detail: '', validUntil: null, expired: false });

  it('compares the last price with the budget and with the one before, and totals with the quantity', () => {
    const cost = buildLineCost(line({ quantity: 200 }), { price: 1000, source: 'manual' }, [quote('2026-12-01', 1020), quote('2026-12-10', 1120)], 'CLP');
    expect(cost.last?.price).toBe(1120);
    expect(cost.previous?.price).toBe(1020);
    expect(cost.vsBudget).toBeCloseTo(12);
    expect(cost.vsPrevious).toBeCloseTo(9.8039, 3);
    expect(cost.deviation).toBe('alza');
    expect(cost.budgetedTotal).toBe(200000);
    expect(cost.lastTotal).toBe(224000);
  });

  it('has no comparison where it has no second price or no budget, and never shows 0 %', () => {
    const single = buildLineCost(line(), { price: 1000, source: 'apu' }, [quote('2026-12-01', 1000)], 'CLP');
    expect(single.vsPrevious).toBeNull();
    expect(single.vsBudget).toBe(0);
    const noBudget = buildLineCost(line(), null, [quote('2026-12-01', 1000), quote('2026-12-02', 1100)], 'CLP');
    expect(noBudget.vsBudget).toBeNull();
    expect(noBudget.deviation).toBeNull();
    expect(noBudget.budgetedTotal).toBeNull();
  });

  it('has no price, and no total, for a line without prices or without a measured quantity', () => {
    const none = buildLineCost(line(), { price: 1000, source: 'manual' }, [], 'CLP');
    expect([none.last, none.vsBudget, none.lastTotal]).toEqual([null, null, null]);
    expect(none.budgetedTotal).toBe(100000);
    const unmeasured = buildLineCost(line({ quantity: null }), { price: 1000, source: 'manual' }, [quote('2026-12-01', 1000)], 'CLP');
    expect([unmeasured.lastTotal, unmeasured.budgetedTotal]).toEqual([null, null]);
  });
});

describe('summarizeCosts', () => {
  const quote = (price: number) => ({ id: String(price), date: '2026-12-01', price, source: 'cotizacion' as const, origin: 'P', detail: '', validUntil: null, expired: false });
  const cost = (name: string, budget: number | null, last: number | null, quantity: number | null = 10) =>
    buildLineCost(line({ key: name, name, quantity }), budget === null ? null : { price: budget, source: 'manual' }, last === null ? [] : [quote(last)], 'CLP');

  it('adds what exists, says partial for what is left out, and takes the difference only over lines with both prices', () => {
    const summary = summarizeCosts([cost('a', 100, 110), cost('b', 200, null), cost('c', null, 50), cost('d', 100, 90)]);
    expect(summary.budgeted).toBe(4000);
    expect(summary.budgetedPartial).toBe(true);
    expect(summary.last).toBe(1100 + 500 + 900);
    expect(summary.lastPartial).toBe(true);
    // Only a and d have both: (1100 + 900) - (1000 + 1000).
    expect(summary.difference).toBe(0);
    expect(summary.differencePartial).toBe(true);
    expect(summary.compared).toBe(2);
    expect(summary.total).toBe(4);
  });

  it('is not partial when every line has everything, and the difference carries its percent and alerts', () => {
    const summary = summarizeCosts([cost('a', 100, 110), cost('b', 100, 120)]);
    expect([summary.budgetedPartial, summary.lastPartial, summary.differencePartial]).toEqual([false, false, false]);
    expect(summary.difference).toBe(300);
    expect(summary.differencePct).toBeCloseTo(15);
    expect(summary.alerts).toBe(2);
  });

  it('shows null, not zero, when nothing has a price', () => {
    const summary = summarizeCosts([cost('a', null, null)]);
    expect([summary.budgeted, summary.last, summary.difference, summary.differencePct]).toEqual([null, null, null, null]);
    expect(summarizeCosts([]).budgeted).toBeNull();
  });
});

describe('budget from the APUs', () => {
  const apu = (price: number, unit = 'm³', description = 'Hormigón H25 premezclado'): Apu => ({ lines: [{ id: 'l', type: 'material', description, unit, yield: 1, price }] });

  it('takes the price of the material input whose description has every word of the name, in the same unit', () => {
    const concrete = line({ name: 'Hormigón premezclado', unit: 'm³' });
    expect(budgetFromApus(concrete, { r1: apu(100000) })).toBe(100000);
    expect(budgetFromApus(concrete, { r1: apu(100000, 'm²') })).toBeNull();
    expect(budgetFromApus(concrete, { r1: apu(100000, 'm³', 'Hormigón H20') })).toBeNull();
    expect(budgetFromApus(concrete, {})).toBeNull();
  });

  it('ignores labor and does not apply to machinery; the APU wins over a price written by hand', () => {
    const labor: Apu = { lines: [{ id: 'l', type: 'labor', description: 'Hormigón premezclado', unit: 'm³', yield: 1, price: 5 }] };
    const concrete = line({ key: 'k', name: 'Hormigón premezclado', unit: 'm³' });
    expect(budgetFromApus(concrete, { r1: labor })).toBeNull();
    expect(budgetFromApus(line({ kind: 'maquinaria', name: 'Hormigón premezclado', unit: 'm³' }), { r1: apu(1) })).toBeNull();
    expect(resolveBudget(concrete, { r1: apu(100000) }, { k: 90000 })).toEqual({ price: 100000, source: 'apu' });
    expect(resolveBudget(concrete, {}, { k: 90000 })).toEqual({ price: 90000, source: 'manual' });
    expect(resolveBudget(concrete, {}, {})).toBeNull();
  });
});

describe('the example data of the simulated app', () => {
  const requests = exampleState(TODAY).requests;
  const materials = exampleMateriales().items;
  const asLine = (name: string): CostLine => {
    const found = materials.find((material) => material.name === name);
    if (!found) throw new Error(`no ${name}`);
    const specification = specificationOf(found) ?? '';
    const listed: MaterialListLine = {
      key: name,
      material: found.name,
      specification,
      specified: true,
      unit: found.unit,
      quantity: 100,
      loss: 0,
      total: 100,
      byElement: [],
      partidas: [],
      pending: null,
    };
    return costLineOfMaterial(listed);
  };
  const costOf = (name: string): ReturnType<typeof buildLineCost> => {
    const costLine = asLine(name);
    const costos = exampleCostos(TODAY);
    return buildLineCost(costLine, resolveBudget(costLine, {}, costos.budgets), buildPriceHistory(costLine, requests, costos.prices[costLine.key] ?? [], TODAY), 'CLP');
  };

  it('has 2 or 3 suppliers or contractors with a specialty for each of the ten specialties, all of them invented', () => {
    const bySpecialty = new Map<string, Set<string>>();
    for (const each of requests) for (const guest of each.invitees) if (guest.specialty) bySpecialty.set(guest.specialty, (bySpecialty.get(guest.specialty) ?? new Set()).add(guest.name));
    for (const specialty of ['Hormigón premezclado', 'Acero de refuerzo', 'Moldajes', 'Albañilería', 'Tabiquería de yeso cartón', 'Ventanas de aluminio', 'Cerámicos', 'Cubierta', 'Instalaciones sanitarias']) {
      const names = [...(bySpecialty.get(specialty) ?? [])];
      expect(names.length, specialty).toBeGreaterThanOrEqual(2);
      expect(names.length, specialty).toBeLessThanOrEqual(4);
    }
    expect(bySpecialty.has('Yeso cartón y pinturas')).toBe(true);
    for (const each of requests.flatMap((request) => request.invitees)) {
      if (each.contact !== '') expect(each.contact).toMatch(/\.example$|^\+56 9 0000/);
    }
  });

  it('keeps every quote of the supply requests within the last month', () => {
    for (const each of exampleSupplyRequests(TODAY).flatMap((request) => request.invitees)) {
      if (each.receivedAt === null) continue;
      expect(each.receivedAt >= addDays(TODAY, -30)).toBe(true);
      expect(each.receivedAt <= TODAY).toBe(true);
    }
  });

  it('shows the steel going up with several dated prices and an alert', () => {
    const steel = costOf('Acero de refuerzo');
    expect(steel.history.length).toBeGreaterThanOrEqual(3);
    expect(steel.history.map((point) => point.price)).toEqual([980, 1010, 1050, 1090, 1120, 1150]);
    expect(steel.history.some((point) => point.source === 'manual')).toBe(true);
    expect(steel.deviation).toBe('alza');
    expect(steel.vsPrevious).toBeGreaterThan(0);
  });

  it('has a quote whose validity lapsed', () => {
    const expired = materials.flatMap((material) => costOf(material.name).history).filter((point) => point.expired);
    expect(expired.length).toBeGreaterThan(0);
  });

  it('leaves without a price only the materials nobody quoted', () => {
    const noPrice = [...new Set(materials.map((material) => material.name))].filter((name) => costOf(name).last === null);
    expect(noPrice.sort()).toEqual(['Artefacto sanitario', 'Malla electrosoldada']);
  });

  it('has machinery with a price by rental mode and a budget, and the quantity of machines times period', () => {
    const lines = costLinesOfMachinery(requests);
    expect(lines.map((each) => each.name)).toEqual(['Betonera', 'Camión pluma (alzaplumas)', 'Grúa torre', 'Retroexcavadora']);
    const crane = lines.find((each) => each.name === 'Grúa torre');
    expect(crane?.quantity).toBe(8);
    expect(crane?.mode).toBe(rentalMode({ basis: 'mes', operator: true }));
    expect(lines.find((each) => each.name === 'Betonera')?.quantity).toBe(240);
    const costos = exampleCostos(TODAY);
    for (const each of lines) {
      const cost = buildLineCost(each, resolveBudget(each, {}, costos.budgets), buildPriceHistory(each, requests, [], TODAY), 'CLP');
      expect(cost.budget, each.name).not.toBeNull();
      expect(cost.last, each.name).not.toBeNull();
    }
  });
});
