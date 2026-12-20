import { describe, expect, it, vi } from 'vitest';
import { ApiError } from './errors';
import type { ItemOut } from './estudio';
import { createMockEstudio } from './estudioMock';
import { budgetInput, unitKey, valuationGap, type BudgetOut, type ValuedItem } from './propuesta';
import { createHttpPropuesta } from './propuestaHttp';
import { createMockPropuesta } from './propuestaMock';

const review = (extra: Partial<ItemOut['review']> = {}): ItemOut['review'] => ({
  version: 3,
  method: 'cubicacion',
  reason: 'r',
  reviewer: 'Ana',
  created_at: '2026-12-20T00:00:00Z',
  status: 'calculado',
  quantity: '12.5',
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
});

const itemOf = (extra: Partial<ItemOut['review']> = {}, unit = 'ml'): ItemOut => ({ id: 'i1', code: '1.2', description: 'Cierro', unit, position: 1, review: review(extra) });

const budgetJson = (items: unknown[] = []) => ({
  project_id: 'p1',
  project_name: 'A',
  version: 2,
  currency: 'UF',
  clp_per_uf: null,
  general_expenses_pct: 20,
  profit_pct: '7',
  vat_pct: '19',
  items,
  direct_cost: 5.625,
  general_expenses: '1.125',
  profit: null,
  profit_base: null,
  net: null,
  vat: null,
  total: null,
  notes: [],
  blockers: ['1.1 · Falta la decisión de inclusión.'],
});

const fakeFetch = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  vi.fn(async (_url: RequestInfo | URL, _init?: RequestInit) => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status, headers }));

describe('createHttpPropuesta', () => {
  it('reads the budget with every amount a decimal string and null where the server gave null', async () => {
    const row = { item: { ...itemOf(), review: { ...review(), quantity: 12.5 } }, pricing: null, price: null, unit_price: 0.45, subtotal: '5.625', issue: null };
    const fetchFn = fakeFetch(200, budgetJson([row]));
    const budget = (await createHttpPropuesta({ fetchFn }).getBudget('p/1')) as BudgetOut;
    expect(fetchFn.mock.calls[0][0]).toBe('/api/projects/p%2F1/study/budget');
    expect(budget.general_expenses_pct).toBe('20');
    expect(budget.direct_cost).toBe('5.625');
    expect(budget.total).toBeNull();
    expect(budget.items[0].unit_price).toBe('0.45');
    expect(budget.items[0].item.review.quantity).toBe('12.5');
  });

  it('a budget not saved yet (404 not_found) reads as null; other errors keep their code', async () => {
    expect(await createHttpPropuesta({ fetchFn: fakeFetch(404, { code: 'not_found', message: 'x', details: {} }) }).getBudget('p1')).toBeNull();
    await expect(createHttpPropuesta({ fetchFn: fakeFetch(500, 'boom') }).getBudget('p1')).rejects.toMatchObject({ status: 500 });
  });

  it('saves with PUT and keeps the 409 budget_version_changed with its details', async () => {
    const fetchFn = fakeFetch(409, { code: 'budget_version_changed', message: 'x', details: { current_version: 4 } });
    const api = createHttpPropuesta({ fetchFn });
    const error = await api.saveBudget('p1', { version: 1, currency: 'CLP', selections: [], notes: [] }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ code: 'budget_version_changed', details: { current_version: 4 } });
    expect(fetchFn.mock.calls[0][1]).toMatchObject({ method: 'PUT' });
    expect(JSON.parse(String(fetchFn.mock.calls[0][1]?.body))).toEqual({ version: 1, currency: 'CLP', selections: [], notes: [] });
  });

  it('filters the price catalog by unit and imports a batch under `records`', async () => {
    const fetchFn = fakeFetch(200, [{ id: 'x', amount: 3, unit: 'ml' }]);
    const api = createHttpPropuesta({ fetchFn });
    const [price] = await api.listPrices({ unit: 'm2', query: 'losa' });
    expect(fetchFn.mock.calls[0][0]).toBe('/api/unit-prices?query=losa&unit=m2');
    expect(price.amount).toBe('3');
    await api.importPrices([]);
    expect(fetchFn.mock.calls[1][0]).toBe('/api/unit-prices:import');
    expect(JSON.parse(String(fetchFn.mock.calls[1][1]?.body))).toEqual({ records: [] });
  });

  it('downloads workbooks with the name of Content-Disposition, and sends the template as multipart', async () => {
    const fetchFn = fakeFetch(200, 'xlsx', { 'Content-Disposition': 'attachment; filename="plantilla-completada.xlsx"' });
    const api = createHttpPropuesta({ fetchFn });
    const file = new File(['x'], 'itemizado.xlsx');
    const book = await api.fillTemplate('p1', file, 'Hoja 1');
    expect(book.filename).toBe('plantilla-completada.xlsx');
    expect(fetchFn.mock.calls[0][0]).toBe('/api/projects/p1/study/budget:fill-template');
    const form = fetchFn.mock.calls[0][1]?.body as FormData;
    expect(form.get('sheet')).toBe('Hoja 1');
    expect((form.get('file') as File).name).toBe('itemizado.xlsx');
    expect((await createHttpPropuesta({ fetchFn: fakeFetch(200, 'x') }).offerXlsx('p1', 'o/1')).filename).toBe('oferta.xlsx');
  });

  it('closing an offer that still has blockers keeps them in the details (409 offer_incomplete)', async () => {
    const api = createHttpPropuesta({ fetchFn: fakeFetch(409, { code: 'offer_incomplete', message: 'x', details: { blockers: ['a', 'b'] } }) });
    await expect(api.freezeOffer('p1', { version: 1, request_id: 'r', reviewer: 'Ana' })).rejects.toMatchObject({ code: 'offer_incomplete', details: { blockers: ['a', 'b'] } });
  });
});

describe('valuationGap', () => {
  const settings = { currency: 'UF' as const, clp_per_uf: null };
  const pricing = { item_id: 'i1', item_version: 3, price_id: 'p', reviewer: 'Ana', specification: 's', inclusions: 'i', cost_basis: 'c' };
  const price = { id: 'p', version: 1, reference: 'r', description: 'd', unit: 'm', currency: 'UF' as const, amount: '1', source: { document: 'd', locator: 'l', detail: 'x' }, observed_on: null, specification: null, inclusions: null, cost_basis: null, created_at: '' };
  const row = (item: ItemOut, extra: Partial<ValuedItem> = {}): ValuedItem => ({ item, pricing: null, price: null, unit_price: null, subtotal: null, issue: 'server text', ...extra });

  it('says why a partida is not valued, from its state and never from the server text', () => {
    expect(valuationGap(row(itemOf({ inclusion: 'excluido' })), settings)).toBe('excluded');
    expect(valuationGap(row(itemOf({ inclusion: 'pendiente' })), settings)).toBe('inclusion_pending');
    expect(valuationGap(row(itemOf()), settings)).toBe('needs_price');
    expect(valuationGap(row(itemOf({ version: 4 }), { pricing, price }), settings)).toBe('new_revision');
    expect(valuationGap(row(itemOf({ approval: 'pendiente' }), { pricing, price }), settings)).toBe('needs_approval');
    expect(valuationGap(row(itemOf({}, 'm2'), { pricing, price }), settings)).toBe('unit_mismatch');
    expect(valuationGap(row(itemOf(), { pricing, price: { ...price, currency: 'CLP' } }), settings)).toBe('needs_exchange_rate');
    expect(valuationGap(row(itemOf(), { pricing, price, subtotal: '5' }), settings)).toBeNull();
  });

  it('compares units like the server (ml is m, m² is m2)', () => {
    expect(unitKey(' ML ')).toBe('m');
    expect(unitKey('m²')).toBe('m2');
    expect(unitKey('ud')).toBe('un');
  });
});

describe('createMockPropuesta', () => {
  async function setup() {
    const estudio = createMockEstudio({ seed: true, delayMs: 0 });
    const api = createMockPropuesta({ estudio, delayMs: 0 });
    const items = await estudio.listItems('p1');
    const fence = items.find((item) => item.code === '1.2') as ItemOut;
    const measured = await estudio.reviewQuantity('p1', fence.id, { version: 1, reason: 'Medido', reviewer: 'Ana', status: 'cubicado', scope: 'Todo', quantity: '150' });
    const decided = await estudio.decide('p1', fence.id, { version: measured.review.version, reason: 'ok', reviewer: 'Ana', approval: 'aprobado', inclusion: 'incluido' });
    return { estudio, api, items, fence: decided };
  }

  it('has no budget until the first save (version 0), and keeps every partida, valued or not', async () => {
    const { api, items, fence } = await setup();
    expect(await api.getBudget('p1')).toBeNull();
    const created = await api.saveBudget('p1', { version: 0, currency: 'UF', selections: [], notes: [] });
    expect(created.version).toBe(1);
    expect(created.items).toHaveLength(items.length);
    expect(created.direct_cost).toBeNull();
    const [price] = await api.importPrices([{ reference: '1.2', description: 'Cierro', unit: fence.unit, currency: 'UF', amount: '2', source: { document: 'd', locator: 'l', detail: 'x' } }]);
    const selection = { item_id: fence.id, item_version: fence.review.version, price_id: price.id, reviewer: 'Ana', specification: 's', inclusions: 'i', cost_basis: 'c' };
    const valued = await api.saveBudget('p1', budgetInput(created, { selections: [selection] }));
    expect(valued.items.find((row) => row.item.id === fence.id)?.subtotal).toBe('300');
    expect(valued.direct_cost).toBe('300');
    expect(valued.total).not.toBeNull();
    await expect(api.saveBudget('p1', budgetInput(created))).rejects.toMatchObject({ code: 'budget_version_changed' });
  });

  it('refuses a price on a partida that is not approved and included, and an offer with blockers', async () => {
    const { api, items } = await setup();
    const created = await api.saveBudget('p1', { version: 0, currency: 'UF', selections: [], notes: [] });
    const other = items.find((item) => item.code === '1.3') as ItemOut;
    const [price] = await api.importPrices([{ reference: 'x', description: 'x', unit: other.unit, currency: 'UF', amount: '1', source: { document: 'd', locator: 'l', detail: 'x' } }]);
    const selection = { item_id: other.id, item_version: 1, price_id: price.id, reviewer: 'Ana', specification: 's', inclusions: 'i', cost_basis: 'c' };
    await expect(api.saveBudget('p1', budgetInput(created, { selections: [selection] }))).rejects.toMatchObject({ code: 'invalid_study' });
    await expect(api.freezeOffer('p1', { version: 1, request_id: 'r', reviewer: 'Ana' })).rejects.toMatchObject({ code: 'offer_incomplete' });
  });
});
