// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { flujoContract, flujoContractOf } from './contract';
import { DEFAULT_PARAMS } from './model';

const offer = { neto: 8_000_000 };

describe('flujoContract', () => {
  it('takes the offer of Presupuesto when it has a total, whatever was typed before', () => {
    expect(flujoContract(offer, null)).toEqual({ amount: 8_000_000, fromBudget: true });
    expect(flujoContract(offer, 5_000_000)).toEqual({ amount: 8_000_000, fromBudget: true });
    expect(flujoContract(offer, 5_000_000, false)).toEqual({ amount: 8_000_000, fromBudget: true });
  });

  it('takes the typed amount when «Usar otro monto» is on, and the budget again when it is off', () => {
    expect(flujoContract(offer, 5_000_000, true)).toEqual({ amount: 5_000_000, fromBudget: false });
    expect(flujoContract(offer, 5_000_000, false)).toEqual({ amount: 8_000_000, fromBudget: true });
  });

  it('keeps the budget when the switch is on but no amount was typed', () => {
    expect(flujoContract(offer, null, true)).toEqual({ amount: 8_000_000, fromBudget: true });
    expect(flujoContract(offer, 0, true)).toEqual({ amount: 8_000_000, fromBudget: true });
  });

  it('without a budget total takes the typed amount, or 0', () => {
    expect(flujoContract(null, 3_000_000)).toEqual({ amount: 3_000_000, fromBudget: false });
    expect(flujoContract(null, 3_000_000, true)).toEqual({ amount: 3_000_000, fromBudget: false });
    expect(flujoContract(null, null)).toEqual({ amount: 0, fromBudget: false });
  });

  it('reads the saved parameters of the tab', () => {
    expect(flujoContractOf(offer, { ...DEFAULT_PARAMS, manualAmount: 5_000_000, useManual: true })).toEqual({ amount: 5_000_000, fromBudget: false });
    expect(flujoContractOf(offer, { ...DEFAULT_PARAMS, manualAmount: 5_000_000 })).toEqual({ amount: 8_000_000, fromBudget: true });
  });
});
