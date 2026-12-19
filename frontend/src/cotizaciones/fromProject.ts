import { useQuery } from '@tanstack/react-query';
import { useApi } from '../api/context';
import { queryKeys } from '../api/queries';
import type { Condition } from '../api/types';
import { KIND_LABEL, quantityLabel } from '../conditions/catalog';
import { UOM_LABEL, qkey as specKey } from '../domain/quantityMatrix';
import { roundQuantity } from '../lib/quantities';
import { newId, type ItemLink, type QuoteItem } from './model';

/** One quantity of one partida of the project, as it can be asked in a quote. */
export type QuantityOption = {
  /** `conditionId|qkey`: the same key as the price of the itemizado. */
  key: string;
  conditionId: string;
  qkey: string;
  partida: string;
  kindLabel: string;
  /** Name of the quantity ("Superficie (una cara)"), to tell apart the ones of a partida with several. */
  quantityName: string;
  /** Unit as shown ("m²"). */
  unit: string;
  /** As measured, or `null` when it is not (no scale yet): never zero. */
  total: number | null;
};

const bySortIndex = (conditions: Condition[]) => [...conditions].sort((a, b) => a.sort_index - b.sort_index);

/**
 * The quantities of the project, from the same queries as the itemizado (`listConditions` and `listQuantities`).
 * Asks only when `enabled`, so the tab does not load them until someone wants to add items from them.
 */
export function useQuantityOptions(projectId: string, enabled: boolean) {
  const api = useApi();
  const conditions = useQuery({
    queryKey: queryKeys.conditions(projectId),
    queryFn: () => api.listConditions(projectId),
    select: bySortIndex,
    enabled,
  });
  const totals = useQuery({ queryKey: queryKeys.quantities(projectId), queryFn: () => api.listQuantities(projectId), enabled });

  const error = conditions.error ?? totals.error ?? null;
  const ready = conditions.isSuccess && totals.isSuccess;
  const options = ready ? buildOptions(conditions.data, totals.data) : [];
  return {
    options,
    isLoading: enabled && !error && !ready,
    error,
    refetch: () => {
      if (conditions.isError) void conditions.refetch();
      if (totals.isError) void totals.refetch();
    },
  };
}

export function buildOptions(conditions: readonly Condition[], totals: readonly { condition_id: string; qkey: string; total: number | null }[]): QuantityOption[] {
  const totalByKey = new Map(totals.map((total) => [`${total.condition_id}|${total.qkey}`, total.total]));
  const options: QuantityOption[] = [];
  for (const condition of conditions) {
    for (const spec of condition.quantities) {
      const qkey = specKey(spec);
      const total = totalByKey.get(`${condition.id}|${qkey}`) ?? null;
      options.push({
        key: `${condition.id}|${qkey}`,
        conditionId: condition.id,
        qkey,
        partida: condition.name,
        kindLabel: KIND_LABEL[condition.kind],
        quantityName: quantityLabel(spec.type),
        unit: UOM_LABEL[spec.uom] ?? spec.uom,
        total: total === null ? null : roundQuantity(total, spec.uom),
      });
    }
  }
  return options;
}

/** The link an item keeps with its quantity. */
export const linkOf = (option: QuantityOption): ItemLink => ({
  conditionId: option.conditionId,
  qkey: option.qkey,
  partida: option.partida,
  kind: option.kindLabel,
});

/**
 * Items for a request from quantities of the project. The quantity is the measured one; one that is not measured (or is
 * zero) stays unknown. A partida with several quantities gets the name of each one in the description.
 */
export function itemsFromOptions(selected: readonly QuantityOption[], all: readonly QuantityOption[] = selected): QuoteItem[] {
  return selected.map((option) => {
    const several = all.some((other) => other !== option && other.conditionId === option.conditionId);
    return {
      id: newId('item'),
      description: several ? `${option.partida}, ${option.quantityName}` : option.partida,
      spec: '',
      unit: option.unit,
      quantity: option.total !== null && option.total > 0 ? option.total : null,
      link: linkOf(option),
    };
  });
}
