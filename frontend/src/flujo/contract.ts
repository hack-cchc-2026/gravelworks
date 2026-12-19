import type { OfferSummary } from '../presupuesto/summary';
import type { FlujoParams } from './model';

export type FlujoContract = {
  /** The contract without IVA; 0 while there is neither a budget total nor an amount typed by hand. */
  amount: number;
  /** Whether the amount is the offer of Presupuesto (otherwise it was typed by hand). */
  fromBudget: boolean;
};

/**
 * The amount the cash flow is built on. The one rule for every screen that shows it (the Flujo tab and the Resumen), so
 * both always show the same contract: the offer of Presupuesto without IVA when it has a total, otherwise the amount
 * typed by hand. With a total, «Usar otro monto» (`useManual`) puts the typed amount in its place; turning it off
 * brings the budget back. A switch that is on with no valid amount typed is ignored: the budget stays.
 */
export function flujoContract(offer: Pick<OfferSummary, 'neto'> | null, manualAmount: number | null, useManual = false): FlujoContract {
  const typed = manualAmount !== null && manualAmount > 0 ? manualAmount : null;
  if (offer && !(useManual && typed !== null)) return { amount: offer.neto, fromBudget: true };
  return { amount: manualAmount ?? 0, fromBudget: false };
}

/** The same rule, from the saved parameters of the tab. */
export const flujoContractOf = (offer: Pick<OfferSummary, 'neto'> | null, params: Pick<FlujoParams, 'manualAmount' | 'useManual'>): FlujoContract =>
  flujoContract(offer, params.manualAmount, params.useManual);
