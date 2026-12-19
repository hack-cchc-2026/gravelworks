import { useDetailedGg } from '../gastos/useDetailedGg';
import { useItemizado, type Itemizado } from '../itemizado/useItemizado';
import type { Currency } from '../itemizado/money';
import { usePrices } from '../itemizado/prices';
import { summarize } from '../itemizado/rows';
import { missingRows, summarizeOffer, type OfferSummary } from '../presupuesto/summary';
import { usePresupuestoSettings } from '../presupuesto/stores';

export type BudgetTotal = {
  itemizado: Itemizado;
  currency: Currency;
  /** The offer of Presupuesto, or `null` while no row has a price (a missing price is not zero). */
  offer: OfferSummary | null;
  /** Rows left out of the offer: not measured yet, or without a price. The offer is partial while there are any. */
  missing: number;
};

/**
 * The total of the offer of a project, built the way the Presupuesto tab builds it: same rows, same prices, same
 * percentages and the same `summarizeOffer`, so both tabs always show the same number.
 */
export function useBudgetTotal(projectId: string): BudgetTotal {
  const itemizado = useItemizado(projectId);
  const { prices, currency } = usePrices(projectId);
  const { settings } = usePresupuestoSettings(projectId);
  const summary = summarize(itemizado.rows, prices);
  const ggDetail = useDetailedGg(projectId, summary.directCost, currency);
  const missing = missingRows(summary);
  const contributing = itemizado.rows.length - missing;
  const offer = contributing > 0 ? summarizeOffer(summary.directCost, settings, currency, ggDetail) : null;
  return { itemizado, currency, offer, missing };
}
