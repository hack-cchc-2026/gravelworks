import { ApiError } from './errors';
import type { EstudioApi, ItemOut } from './estudio';
import {
  unitKey,
  type BudgetInput,
  type BudgetOut,
  type OfferOut,
  type PriceDefinition,
  type PriceOut,
  type PriceSelection,
  type PropuestaApi,
  type ValuedItem,
} from './propuesta';

export type MockPropuestaOptions = {
  /** The simulated study, read to value its partidas. */
  estudio: Pick<EstudioApi, 'listItems'>;
  delayMs?: number;
  uuid?: () => string;
  now?: () => Date;
};

type Settings = Required<Omit<BudgetInput, 'version' | 'clp_per_uf'>> & { clp_per_uf: string | null };
type Saved = { version: number; settings: Settings };

/** The commercial defaults of the Takeoff (`defaults_centrales.yaml`): 20 % GG and 7 % utilidad. */
const DEFAULT_GG = '20';
const DEFAULT_PROFIT = '7';
const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/** Rounds like the server: whole pesos, or four decimals of UF. Simulation only: the real figures are the server's. */
const money = (value: number, currency: 'CLP' | 'UF') => (currency === 'CLP' ? Math.round(value) : Math.round(value * 1e4) / 1e4);
const str = (value: number) => String(Number(value.toFixed(10)));

/**
 * The budget and the offers in memory, valued like the server does (`proposal.py`): a price only values an approved,
 * included partida with a quantity, in the same unit; anything else leaves its subtotal null. Not a real workbook.
 */
export function createMockPropuesta(options: MockPropuestaOptions): PropuestaApi {
  const delayMs = options.delayMs ?? 120;
  const uuid = options.uuid ?? (() => crypto.randomUUID());
  const now = options.now ?? (() => new Date());
  const budgets = new Map<string, Saved>();
  const offers = new Map<string, { projectId: string; requestId: string; version: number; offer: OfferOut }>();
  const prices: PriceOut[] = [];

  const wait = <T>(value: () => T | Promise<T>): Promise<T> =>
    new Promise((resolve, reject) => setTimeout(() => Promise.resolve().then(value).then(resolve, reject), delayMs));

  function problem(item: ItemOut, selection: PriceSelection, price: PriceOut | undefined, settings: Settings): string | null {
    if (item.review.version !== selection.item_version) return 'La partida tiene una revisión nueva.';
    if (item.review.approval !== 'aprobado' || item.review.quantity === null) return 'La cantidad requiere aprobación profesional.';
    if (item.review.inclusion !== 'incluido') return 'La partida está pendiente de inclusión en la oferta.';
    if (!price || unitKey(price.unit) !== unitKey(item.unit)) return 'La unidad del PU debe corresponder a la unidad de la partida.';
    if (price.currency !== settings.currency && settings.clp_per_uf === null) return 'Registre la equivalencia CLP por UF.';
    return null;
  }

  async function value(projectId: string, saved: Saved): Promise<BudgetOut> {
    const { settings } = saved;
    const items = await options.estudio.listItems(projectId);
    const bySelection = new Map(settings.selections.map((selection) => [selection.item_id, selection]));
    const rows: ValuedItem[] = items.map((item) => {
      const selection = bySelection.get(item.id);
      if (!selection) return { item, pricing: null, price: null, unit_price: null, subtotal: null, issue: item.review.inclusion === 'incluido' ? 'Falta seleccionar un PU.' : null };
      const price = prices.find((p) => p.id === selection.price_id);
      const issue = problem(item, selection, price, settings);
      if (issue || !price) return { item, pricing: selection, price: price ?? null, unit_price: null, subtotal: null, issue };
      const rate = Number(settings.clp_per_uf ?? 1);
      const amount = Number(price.amount);
      const unit = price.currency === settings.currency ? amount : settings.currency === 'CLP' ? amount * rate : amount / rate;
      return { item, pricing: selection, price, unit_price: str(unit), subtotal: str(money(Number(item.review.quantity) * unit, settings.currency)), issue: null };
    });
    const subtotals = rows.flatMap((row) => (row.subtotal === null ? [] : [Number(row.subtotal)]));
    const direct = subtotals.length ? subtotals.reduce((a, b) => a + b, 0) : null;
    const vatPct = settings.taxable ? 19 : 0;
    const gg = direct === null ? null : money((direct * Number(settings.general_expenses_pct)) / 100, settings.currency);
    const base = direct === null || gg === null ? null : direct + gg;
    const profit = base === null ? null : money((base * Number(settings.profit_pct)) / 100, settings.currency);
    const net = base === null || profit === null ? null : base + profit;
    const vat = net === null ? null : money((net * vatPct) / 100, settings.currency);
    const blockers: string[] = [];
    for (const row of rows) {
      const { review } = row.item;
      if (review.inclusion === 'pendiente') blockers.push(`${row.item.code} · Falta la decisión de inclusión.`);
      else if (review.inclusion === 'incluido' && row.subtotal === null) blockers.push(`${row.item.code} · ${row.issue ?? 'Falta valorizar la partida.'}`);
      if (review.inclusion === 'incluido' && review.status === 'parcial') blockers.push(`${row.item.code} · Resuelva el alcance parcial.`);
    }
    if (direct === null) blockers.push('La oferta requiere al menos una partida valorizada.');
    const orNull = (n: number | null) => (n === null ? null : str(n));
    return {
      project_id: projectId,
      project_name: projectId,
      version: saved.version,
      currency: settings.currency,
      clp_per_uf: settings.clp_per_uf,
      general_expenses_pct: settings.general_expenses_pct,
      profit_pct: settings.profit_pct,
      vat_pct: String(vatPct),
      items: rows,
      direct_cost: orNull(direct),
      general_expenses: orNull(gg),
      profit: orNull(profit),
      profit_base: orNull(base),
      net: orNull(net),
      vat: orNull(vat),
      total: net === null || vat === null ? null : str(net + vat),
      notes: [...settings.notes],
      blockers,
    };
  }

  const fakeWorkbook = (filename: string, text: string) => ({ blob: new Blob([`Simulated workbook (not a real Excel).\n\n${text}`], { type: XLSX }), filename });
  const sheetText = (b: BudgetOut) =>
    b.items.map((row) => [row.item.code, row.item.description, row.item.unit, row.item.review.quantity ?? '', row.unit_price ?? '', row.subtotal ?? ''].join('\t')).join('\n');

  function saved(projectId: string): Saved {
    const found = budgets.get(projectId);
    if (!found) throw new ApiError(404, 'not_found', 'presupuesto de trabajo no existe');
    return found;
  }

  return {
    getBudget: (projectId) =>
      wait(async () => {
        const found = budgets.get(projectId);
        return found ? value(projectId, found) : null;
      }),
    saveBudget: (projectId, input) =>
      wait(async () => {
        const current = budgets.get(projectId)?.version ?? 0;
        if (input.version !== current) throw new ApiError(409, 'budget_version_changed', 'El presupuesto cambió.', { current_version: current });
        const items = await options.estudio.listItems(projectId);
        const settings: Settings = {
          currency: input.currency,
          clp_per_uf: input.clp_per_uf ?? null,
          general_expenses_pct: input.general_expenses_pct ?? DEFAULT_GG,
          profit_pct: input.profit_pct ?? DEFAULT_PROFIT,
          taxable: input.taxable ?? true,
          selections: input.selections,
          notes: input.notes,
        };
        const seen = new Set<string>();
        for (const selection of input.selections) {
          const item = items.find((i) => i.id === selection.item_id);
          if (!item) throw new ApiError(404, 'not_found', 'partida no existe');
          if (seen.has(item.id)) throw new ApiError(422, 'invalid_study', 'Cada partida admite un PU por presupuesto de trabajo.');
          seen.add(item.id);
          const issue = problem(item, selection, prices.find((p) => p.id === selection.price_id), settings);
          if (issue) throw new ApiError(422, 'invalid_study', issue, { item_code: item.code });
        }
        const next = { version: current + 1, settings };
        budgets.set(projectId, next);
        return value(projectId, next);
      }),
    listPrices: (filters = {}) =>
      wait(() =>
        prices.filter(
          (p) =>
            (!filters.query || p.description.toLowerCase().includes(filters.query.toLowerCase())) &&
            (!filters.unit || unitKey(p.unit) === unitKey(filters.unit)),
        ),
      ),
    importPrices: (records: PriceDefinition[]) =>
      wait(() => {
        if (new Set(records.map((r) => r.reference)).size !== records.length) throw new ApiError(422, 'invalid_study', 'Referencias repetidas.');
        return records.map((record) => {
          const history = prices.filter((p) => p.reference === record.reference).sort((a, b) => b.version - a.version);
          const latest = history[0];
          if (latest && latest.amount === record.amount && latest.unit === record.unit && latest.currency === record.currency && latest.description === record.description) return latest;
          const created: PriceOut = {
            observed_on: null,
            specification: null,
            inclusions: null,
            cost_basis: null,
            ...record,
            id: uuid(),
            version: (latest?.version ?? 0) + 1,
            created_at: now().toISOString(),
          };
          prices.push(created);
          return created;
        });
      }),
    budgetXlsx: (projectId) => wait(async () => fakeWorkbook('presupuesto.xlsx', sheetText(await value(projectId, saved(projectId))))),
    fillTemplate: (projectId, file) => wait(async () => fakeWorkbook('plantilla-completada.xlsx', `${file.name}\n${sheetText(await value(projectId, saved(projectId)))}`)),
    // The simulation does not price on its own: like a backend without the endpoint.
    assignPrices: () => wait(() => null),
    freezeOffer: (projectId, input) =>
      wait(async () => {
        const prior = [...offers.values()].find((o) => o.projectId === projectId && o.requestId === input.request_id);
        if (prior) {
          if (prior.version !== input.version || prior.offer.reviewer !== input.reviewer) throw new ApiError(409, 'offer_request_reused', 'La clave de cierre ya corresponde a otra solicitud.');
          return prior.offer;
        }
        const current = saved(projectId);
        if (current.version !== input.version) throw new ApiError(409, 'budget_version_changed', 'El presupuesto cambió.', { current_version: current.version });
        const snapshot = await value(projectId, current);
        if (snapshot.blockers.length) throw new ApiError(409, 'offer_incomplete', 'El checklist de cierre tiene decisiones pendientes.', { blockers: snapshot.blockers });
        const offer: OfferOut = { id: uuid(), reviewer: input.reviewer, created_at: now().toISOString(), budget: snapshot };
        offers.set(offer.id, { projectId, requestId: input.request_id, version: input.version, offer });
        return offer;
      }),
    getOffer: (projectId, offerId) =>
      wait(() => {
        const found = offers.get(offerId);
        if (!found || found.projectId !== projectId) throw new ApiError(404, 'not_found', 'oferta no existe');
        return found.offer;
      }),
    offerXlsx: (projectId, offerId) =>
      wait(() => {
        const found = offers.get(offerId);
        if (!found || found.projectId !== projectId) throw new ApiError(404, 'not_found', 'oferta no existe');
        return fakeWorkbook('oferta.xlsx', sheetText(found.offer.budget));
      }),
  };
}
