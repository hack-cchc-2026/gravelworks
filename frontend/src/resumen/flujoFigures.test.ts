// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { flujoContract } from '../flujo/contract';
import { DEFAULT_PARAMS } from '../flujo/model';
import { flujoFigures } from './flujoFigures';

const input = (contract: number, extra: Partial<typeof DEFAULT_PARAMS> = {}) => ({
  contract,
  fromBudget: true,
  partial: false,
  params: { ...DEFAULT_PARAMS, ...extra },
  currency: 'CLP' as const,
});

describe('flujoFigures', () => {
  it('has nothing to say without a contract', () => {
    expect(flujoFigures(input(0))).toBeNull();
  });

  it('takes the first estado de pago, net of the advance given back and the retention', () => {
    // Linear, 10 months, 10 % advance, 5 % retention: the first estado bills 100, gives back 10 and withholds 5.
    const figures = flujoFigures(input(1_000, { months: 10, curve: 'linear' }));
    expect(figures?.next).toEqual({ label: 'Mes 1', net: 85 });
  });

  it('finds the month the money received reaches half the contract', () => {
    // Advance 100 at the start, then 85 a month: 100 + 85 × 5 = 525 ≥ 500 in month 5, 440 < 500 in month 4.
    expect(flujoFigures(input(1_000, { months: 10, curve: 'linear' }))?.half).toBe('Mes 5');
  });

  it('says «Inicio» when the advance alone is half the contract', () => {
    expect(flujoFigures(input(1_000, { advancePercent: 50 }))?.half).toBe('Inicio');
  });
});

describe('flujoContract', () => {
  it('uses the offer without IVA when the budget has a total', () => {
    expect(flujoContract({ neto: 900 }, 500)).toEqual({ amount: 900, fromBudget: true });
  });

  it('uses the amount typed by hand while the budget has no total', () => {
    expect(flujoContract(null, 500)).toEqual({ amount: 500, fromBudget: false });
    expect(flujoContract(null, null)).toEqual({ amount: 0, fromBudget: false });
  });
});
