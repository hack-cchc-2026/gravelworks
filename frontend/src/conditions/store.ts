import { create } from 'zustand';
import type { LengthUnit } from './dimensions';

/**
 * Client-only state of the conditions panel. Nothing here is saved by the API.
 *
 * `activeConditionId` is the condition new shapes will belong to. The drawing
 * tools read it (FE-07): prefer `useActiveCondition(projectId)` from
 * `conditions/queries`, which also returns the kind and the colour.
 */
type ConditionsUiState = {
  activeConditionId: string | null;
  /** Unit in which dimensions are typed. They are always stored in inches. */
  lengthUnit: LengthUnit;
  setActiveCondition: (conditionId: string | null) => void;
  setLengthUnit: (unit: LengthUnit) => void;
};

export const useConditionsStore = create<ConditionsUiState>()((set) => ({
  activeConditionId: null,
  lengthUnit: 'm',
  setActiveCondition: (conditionId) => set({ activeConditionId: conditionId }),
  setLengthUnit: (unit) => set({ lengthUnit: unit }),
}));

/** Id of the condition armed for measuring, or `null`. */
export function useActiveConditionId(): string | null {
  return useConditionsStore((state) => state.activeConditionId);
}

export function useSetActiveCondition(): (conditionId: string | null) => void {
  return useConditionsStore((state) => state.setActiveCondition);
}

export function useLengthUnit(): LengthUnit {
  return useConditionsStore((state) => state.lengthUnit);
}

export function useSetLengthUnit(): (unit: LengthUnit) => void {
  return useConditionsStore((state) => state.setLengthUnit);
}

/** For tests and for leaving a project: back to nothing active, metres. */
export function resetConditionsStore(): void {
  useConditionsStore.setState({ activeConditionId: null, lengthUnit: 'm' });
}
