import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '../api';
import { useApi } from '../api/context';
import type { ItemOut } from '../api/estudio';
import type { BudgetInput, BudgetOut, OfferInput, PriceDefinition } from '../api/propuesta';
import { queryKeys } from '../api/queries';

export const budgetKey = (projectId: string) => ['projects', projectId, 'study', 'budget'] as const;
export const pricesKey = ['unit-prices'] as const;

/** The working budget; `null` while none was saved. */
export function useBudget(projectId: string) {
  const api = useApi();
  return useQuery({ queryKey: budgetKey(projectId), queryFn: () => api.propuesta.getBudget(projectId) });
}

/** Every partida of the study, in order (shared with the cubicación). */
export function useItems(projectId: string) {
  const api = useApi();
  return useQuery<ItemOut[]>({ queryKey: queryKeys.studyItems(projectId), queryFn: () => api.estudio.listItems(projectId) });
}

export function usePrices() {
  const api = useApi();
  return useQuery({ queryKey: pricesKey, queryFn: () => api.propuesta.listPrices() });
}

/** Saves the budget. On 409 `budget_version_changed` the current version is read again. */
export function useSaveBudget(projectId: string) {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: BudgetInput) => api.propuesta.saveBudget(projectId, input),
    onSuccess: (budget) => queryClient.setQueryData<BudgetOut | null>(budgetKey(projectId), budget),
    onError: (error) => {
      if (error instanceof ApiError && error.code === 'budget_version_changed') void queryClient.invalidateQueries({ queryKey: budgetKey(projectId) });
    },
  });
}

/** Imports one new price into the catalog and returns it. */
export function useImportPrice() {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (record: PriceDefinition) => (await api.propuesta.importPrices([record]))[0],
    onSuccess: () => queryClient.invalidateQueries({ queryKey: pricesKey }),
  });
}

export function useFreezeOffer(projectId: string) {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: OfferInput) => api.propuesta.freezeOffer(projectId, input),
    onError: (error) => {
      if (error instanceof ApiError && error.code === 'budget_version_changed') void queryClient.invalidateQueries({ queryKey: budgetKey(projectId) });
    },
  });
}
