/**
 * The working budget of the study and its frozen offers (Takeoff contract «estudio y propuesta»,
 * `docs/contratos/03_estudio_y_propuesta.md` and `backend/app/study_schemas.py` on `dev`): unit prices from a catalog,
 * one price per partida, the commercial percentages, the Excel of the budget, the mandante template filled in, and the
 * offer frozen once every decision is closed. `propuestaHttp.ts` talks to the backend; `propuestaMock.ts` simulates it.
 *
 * Every amount is a decimal string, as the server sends it: parsed only to show it, never to compute. The server
 * computes every subtotal and total; `null` means «not valued» and is never shown as 0.
 */
import type { Decimal, DocumentEvidence, ItemOut } from './estudio';

export type Currency = 'CLP' | 'UF';

/** A version of a unit price of the catalog (`PriceOut`). A change makes a new version; the old one stays. */
export type PriceOut = {
  id: string;
  version: number;
  reference: string;
  description: string;
  unit: string;
  currency: Currency;
  amount: Decimal;
  source: DocumentEvidence;
  observed_on: string | null;
  specification: string | null;
  inclusions: string | null;
  cost_basis: string | null;
  created_at: string;
};

/** What `budget:assign-prices` did: the itemizado it read and the codes it could not price, by reason. */
export type AssignSummary = {
  itemizado: string | null;
  asignadas: number;
  sin_precio: string[];
  sin_cantidad: string[];
  unidad_distinta: string[];
};

/** A record to import (`PriceDefinition`). Same reference and content as the latest gives the same version back. */
export type PriceDefinition = Omit<PriceOut, 'id' | 'version' | 'created_at' | 'observed_on' | 'specification' | 'inclusions' | 'cost_basis'> & {
  observed_on?: string | null;
  specification?: string | null;
  inclusions?: string | null;
  cost_basis?: string | null;
};

/** The price chosen for one partida, tied to the version of the partida it was chosen on (`PriceSelection`). */
export type PriceSelection = {
  item_id: string;
  item_version: number;
  price_id: string;
  reviewer: string;
  specification: string;
  inclusions: string;
  cost_basis: string;
};

/** Body of `PUT /study/budget`. The first write sends version 0. Omitted percentages take the server defaults. */
export type BudgetInput = {
  version: number;
  currency: Currency;
  clp_per_uf?: Decimal | null;
  general_expenses_pct?: Decimal;
  profit_pct?: Decimal;
  taxable?: boolean;
  selections: PriceSelection[];
  notes: string[];
};

/** One partida of the budget (`ValuedItem`). `issue` is server text: console only, never shown. */
export type ValuedItem = {
  item: ItemOut;
  pricing: PriceSelection | null;
  price: PriceOut | null;
  unit_price: Decimal | null;
  subtotal: Decimal | null;
  issue: string | null;
};

/** The working budget, valued by the server (`BudgetOut`). `notes` and `blockers` are server text. */
export type BudgetOut = {
  project_id: string;
  project_name: string;
  version: number;
  currency: Currency;
  clp_per_uf: Decimal | null;
  general_expenses_pct: Decimal;
  profit_pct: Decimal;
  vat_pct: Decimal;
  items: ValuedItem[];
  direct_cost: Decimal | null;
  general_expenses: Decimal | null;
  profit: Decimal | null;
  profit_base: Decimal | null;
  net: Decimal | null;
  vat: Decimal | null;
  total: Decimal | null;
  notes: string[];
  blockers: string[];
};

/** Body of `POST /study/offers`: the current budget version, a retry key and who closes it. */
export type OfferInput = { version: number; request_id: string; reviewer: string };

/** A frozen offer (`OfferOut`): the budget as it was when it was closed. */
export type OfferOut = { id: string; reviewer: string; created_at: string; budget: BudgetOut };

/** A downloaded workbook, with the name the app saves it as. */
export type Workbook = { blob: Blob; filename: string };

export interface PropuestaApi {
  /** The working budget, or `null` while none was saved (404 `not_found`). */
  getBudget(projectId: string): Promise<BudgetOut | null>;
  /** Saves parameters and selections on `version`. 409 `budget_version_changed` (`details.current_version`). */
  saveBudget(projectId: string, input: BudgetInput): Promise<BudgetOut>;
  /** The price catalog, optionally by text and unit. */
  listPrices(filters?: { query?: string; unit?: string }): Promise<PriceOut[]>;
  /** Imports a batch of prices. 409 `price_catalog_changed`. */
  importPrices(records: PriceDefinition[]): Promise<PriceOut[]>;
  /** The Excel of the working budget (budget, memoria de cubicación, PU backing and notes). */
  budgetXlsx(projectId: string): Promise<Workbook>;
  /** Copies the mandante template with quantities and PU filled in, plus the backing sheets. */
  fillTemplate(projectId: string, file: File, sheet?: string): Promise<Workbook>;
  /** Freezes the budget. 409 `offer_incomplete` (`details.blockers`), `budget_version_changed` or `offer_request_reused`. */
  freezeOffer(projectId: string, input: OfferInput): Promise<OfferOut>;
  /**
   * Gives each partida the unit price of its same code and unit in the tender of the project
   * (`POST /study/budget:assign-prices`). `null` when the backend does not offer it yet (404).
   */
  assignPrices(projectId: string): Promise<AssignSummary | null>;
  getOffer(projectId: string, offerId: string): Promise<OfferOut>;
  offerXlsx(projectId: string, offerId: string): Promise<Workbook>;
}

/** Why a partida is not valued yet, chosen on the client from its state (the server's `issue` is never shown). */
export type ValuationGap =
  | 'excluded'
  | 'inclusion_pending'
  | 'needs_approval'
  | 'needs_price'
  | 'new_revision'
  | 'unit_mismatch'
  | 'needs_exchange_rate'
  | null;

/** Mirrors the order of checks of `proposal._selection_problem` / `_valued_item` on the server. */
export function valuationGap(row: ValuedItem, budget: Pick<BudgetOut, 'currency' | 'clp_per_uf'>): ValuationGap {
  const { review } = row.item;
  if (review.inclusion === 'excluido' || review.inclusion === 'no_considerado') return 'excluded';
  if (row.subtotal !== null) return null;
  if (!row.pricing) return review.inclusion === 'incluido' ? 'needs_price' : 'inclusion_pending';
  if (review.version !== row.pricing.item_version) return 'new_revision';
  if (review.approval !== 'aprobado' || review.quantity === null) return 'needs_approval';
  if (review.inclusion !== 'incluido') return 'inclusion_pending';
  if (!row.price || unitKey(row.price.unit) !== unitKey(row.item.unit)) return 'unit_mismatch';
  if (row.price.currency !== budget.currency && budget.clp_per_uf === null) return 'needs_exchange_rate';
  return 'needs_price';
}

export const VALUATION_GAP_LABEL: Record<NonNullable<ValuationGap>, string> = {
  excluded: 'Fuera de la oferta',
  inclusion_pending: 'Falta decidir la inclusión',
  needs_approval: 'Falta aprobar la cantidad',
  needs_price: 'Falta el PU',
  new_revision: 'La partida cambió: revisa el PU',
  unit_mismatch: 'El PU es de otra unidad',
  needs_exchange_rate: 'Falta el valor de la UF',
};

/** The aliases of `study.UNIT_ALIASES` on the server. */
const UNIT_ALIASES: Record<string, string> = { ml: 'm', lm: 'm', sm: 'm2', 'm²': 'm2', 'm³': 'm3', ea: 'un', ud: 'un' };

/** Same unit for the server (`study.unit_key`): trimmed, lower case, with its aliases. */
export function unitKey(unit: string): string {
  const key = unit.trim().toLowerCase();
  return UNIT_ALIASES[key] ?? key;
}

/** A selection can only be saved on an approved, included partida with a quantity (else the server answers 422). */
export const canPrice = (item: ItemOut): boolean =>
  item.review.approval === 'aprobado' && item.review.inclusion === 'incluido' && item.review.quantity !== null;

/** The selections of a budget, as `PUT /budget` takes them back. */
export const selectionsOf = (budget: BudgetOut): PriceSelection[] =>
  budget.items.flatMap((row) => (row.pricing ? [row.pricing] : []));

/** The body that keeps every setting of `budget` and changes only what `change` says. */
export function budgetInput(budget: BudgetOut, change: Partial<Omit<BudgetInput, 'version'>> = {}): BudgetInput {
  return {
    version: budget.version,
    currency: budget.currency,
    clp_per_uf: budget.clp_per_uf,
    general_expenses_pct: budget.general_expenses_pct,
    profit_pct: budget.profit_pct,
    taxable: Number(budget.vat_pct) > 0,
    selections: selectionsOf(budget),
    notes: [],
    ...change,
  };
}
