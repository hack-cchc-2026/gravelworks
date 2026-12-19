import type { Currency } from '../itemizado/money';
import { buildFlujo, monthLabel, type FlujoParams } from '../flujo/model';

/** What the Flujo de caja tab decides about the contract, as the Resumen gets it. */
export type FlujoInput = {
  /** The contract without IVA, by the rule of `flujoContract`. 0 while there is none. */
  contract: number;
  fromBudget: boolean;
  /** The budget leaves rows out (not measured or without price): the contract is partial. */
  partial: boolean;
  params: FlujoParams;
  currency: Currency;
};

export type FlujoFigures = {
  contract: number;
  currency: Currency;
  fromBudget: boolean;
  partial: boolean;
  /** The first estado de pago: the work has no start date yet, so the next one is the first. */
  next: { label: string; net: number } | null;
  /** The month the money received («Acumulado» of the tab) reaches half the contract. */
  half: string | null;
};

/**
 * The few figures of the cash flow the Resumen shows, read from the same plan the Flujo tab draws (`buildFlujo`), so
 * both always agree. `null` while there is no contract: nothing comes in yet.
 */
export function flujoFigures(input: FlujoInput): FlujoFigures | null {
  if (!(input.contract > 0)) return null;
  const plan = buildFlujo(input.contract, input.params, input.currency);
  const first = plan.rows.find((row) => row.kind === 'estado');
  const half = plan.rows.find((row) => row.cumulative >= plan.contract / 2);
  return {
    contract: plan.contract,
    currency: input.currency,
    fromBudget: input.fromBudget,
    partial: input.partial,
    next: first ? { label: monthLabel(first), net: first.net } : null,
    half: half ? monthLabel(half) : null,
  };
}
