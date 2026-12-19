import type { OfferSummary } from '../presupuesto/summary';

export type FlujoContract = {
  /** The contract without IVA; 0 while there is neither a budget total nor an amount typed by hand. */
  amount: number;
  /** Whether the amount is the offer of Presupuesto (otherwise it was typed by hand). */
  fromBudget: boolean;
};

/**
 * The amount the cash flow is built on. The one rule for every screen that shows it (the Flujo tab and the Resumen), so
 * both always show the same contract: the offer of Presupuesto without IVA when it has a total, otherwise the amount
 * typed by hand.
 */
export function flujoContract(offer: Pick<OfferSummary, 'neto'> | null, manualAmount: number | null): FlujoContract {
  if (offer) return { amount: offer.neto, fromBudget: true };
  return { amount: manualAmount ?? 0, fromBudget: false };
}
