import { ApiError, networkError } from './errors';
import { asDecimal, type ItemOut } from './estudio';
import { toApiError } from './http';
import type { AssignSummary, BudgetOut, OfferOut, PriceOut, PropuestaApi, ValuedItem, Workbook } from './propuesta';

export type HttpPropuestaOptions = {
  /** Prefix of the API on the same origin. */
  baseUrl?: string;
  fetchFn?: typeof fetch;
};

const price = (raw: PriceOut): PriceOut => ({ ...raw, amount: asDecimal(raw.amount) ?? '0' });

const item = (raw: ItemOut): ItemOut => ({ ...raw, review: { ...raw.review, quantity: asDecimal(raw.review.quantity) } });

const valued = (raw: ValuedItem): ValuedItem => ({
  item: item(raw.item),
  pricing: raw.pricing ?? null,
  price: raw.price ? price(raw.price) : null,
  unit_price: asDecimal(raw.unit_price),
  subtotal: asDecimal(raw.subtotal),
  issue: raw.issue ?? null,
});

/** Keeps every amount a decimal string (pydantic sends strings; a number is tolerated) and null where it is null. */
export function budget(raw: BudgetOut): BudgetOut {
  return {
    ...raw,
    clp_per_uf: asDecimal(raw.clp_per_uf),
    general_expenses_pct: asDecimal(raw.general_expenses_pct) ?? '0',
    profit_pct: asDecimal(raw.profit_pct) ?? '0',
    vat_pct: asDecimal(raw.vat_pct) ?? '0',
    items: raw.items.map(valued),
    direct_cost: asDecimal(raw.direct_cost),
    general_expenses: asDecimal(raw.general_expenses),
    profit: asDecimal(raw.profit),
    profit_base: asDecimal(raw.profit_base),
    net: asDecimal(raw.net),
    vat: asDecimal(raw.vat),
    total: asDecimal(raw.total),
    notes: raw.notes ?? [],
    blockers: raw.blockers ?? [],
  };
}

const offer = (raw: OfferOut): OfferOut => ({ ...raw, budget: budget(raw.budget) });

/** The name in `Content-Disposition`, or the fallback. */
function filenameOf(response: Response, fallback: string): string {
  const header = response.headers.get('Content-Disposition') ?? '';
  const match = /filename="?([^";]+)"?/i.exec(header);
  return match?.[1] ?? fallback;
}

/**
 * Routes of the contract «estudio y propuesta» of the Takeoff:
 * - `GET|PUT /api/projects/{id}/study/budget` → `BudgetOut` (GET 404 `not_found` while none was saved)
 * - `GET /api/projects/{id}/study/budget.xlsx`, `POST …/budget:fill-template` (multipart `file`, `sheet`) → XLSX
 * - `POST /api/projects/{id}/study/offers` → `OfferOut`; `GET …/offers/{offer_id}` and `…/offers/{offer_id}/budget.xlsx`
 * - `GET /api/unit-prices?query&unit` → `PriceOut[]`; `POST /api/unit-prices:import` `{records}` → `PriceOut[]`
 */
export function createHttpPropuesta(options: HttpPropuestaOptions = {}): PropuestaApi {
  const baseUrl = (options.baseUrl ?? '/api').replace(/\/$/, '');
  const fetchFn = options.fetchFn ?? ((input, init) => fetch(input, init));
  const study = (projectId: string) => `${baseUrl}/projects/${encodeURIComponent(projectId)}/study`;

  async function send(url: string, init: { method?: string; json?: unknown; form?: FormData; accept?: string } = {}): Promise<Response> {
    const headers: Record<string, string> = { Accept: init.accept ?? 'application/json' };
    if (init.json !== undefined) headers['Content-Type'] = 'application/json';
    let response: Response;
    try {
      response = await fetchFn(url, {
        method: init.method ?? 'GET',
        headers,
        ...(init.json !== undefined ? { body: JSON.stringify(init.json) } : init.form ? { body: init.form } : {}),
      });
    } catch (cause) {
      throw networkError(cause);
    }
    if (!response.ok) throw toApiError(response.status, await response.text());
    return response;
  }

  async function json<T>(url: string, init?: Parameters<typeof send>[1]): Promise<T> {
    const text = await (await send(url, init)).text();
    return (text ? JSON.parse(text) : undefined) as T;
  }

  async function workbook(url: string, fallback: string, init: Parameters<typeof send>[1] = {}): Promise<Workbook> {
    const response = await send(url, { ...init, accept: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    return { blob: await response.blob(), filename: filenameOf(response, fallback) };
  }

  return {
    getBudget: async (projectId) => {
      try {
        return budget(await json<BudgetOut>(`${study(projectId)}/budget`));
      } catch (error) {
        if (error instanceof ApiError && error.status === 404 && error.code === 'not_found') return null;
        throw error;
      }
    },
    saveBudget: async (projectId, input) => budget(await json<BudgetOut>(`${study(projectId)}/budget`, { method: 'PUT', json: input })),
    listPrices: async (filters = {}) => {
      const query = new URLSearchParams();
      if (filters.query) query.set('query', filters.query);
      if (filters.unit) query.set('unit', filters.unit);
      const qs = query.toString();
      return (await json<PriceOut[]>(`${baseUrl}/unit-prices${qs ? `?${qs}` : ''}`)).map(price);
    },
    importPrices: async (records) => (await json<PriceOut[]>(`${baseUrl}/unit-prices:import`, { method: 'POST', json: { records } })).map(price),
    budgetXlsx: (projectId) => workbook(`${study(projectId)}/budget.xlsx`, 'presupuesto.xlsx'),
    fillTemplate: (projectId, file, sheet = 'Presupuesto') => {
      const form = new FormData();
      form.append('file', file, file.name);
      form.append('sheet', sheet);
      return workbook(`${study(projectId)}/budget:fill-template`, 'plantilla-completada.xlsx', { method: 'POST', form });
    },
    assignPrices: async (projectId) => {
      try {
        return await json<AssignSummary>(`${study(projectId)}/budget:assign-prices`, { method: 'POST' });
      } catch (error) {
        if (error instanceof ApiError && (error.status === 404 || error.status === 405)) return null;
        throw error;
      }
    },
    freezeOffer: async (projectId, input) => offer(await json<OfferOut>(`${study(projectId)}/offers`, { method: 'POST', json: input })),
    getOffer: async (projectId, offerId) => offer(await json<OfferOut>(`${study(projectId)}/offers/${encodeURIComponent(offerId)}`)),
    offerXlsx: (projectId, offerId) => workbook(`${study(projectId)}/offers/${encodeURIComponent(offerId)}/budget.xlsx`, 'oferta.xlsx'),
  };
}
