import type { Currency } from '../itemizado/money';
import { detailedGgPercent } from './model';
import { useGastos } from './store';

/** The percentage of gastos generales that the offer takes from the detail, or `null` to use the flat one. */
export function useDetailedGg(projectId: string, directCost: number, currency: Currency): number | null {
  const { state } = useGastos(projectId);
  return detailedGgPercent(state, directCost, currency);
}
