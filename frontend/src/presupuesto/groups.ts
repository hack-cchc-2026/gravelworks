import type { ItemRow } from '../itemizado/rows';
import { summarize } from '../itemizado/rows';
import type { Prices } from '../itemizado/prices';
import type { Currency } from '../itemizado/money';
import { ELEMENT_LABEL, ELEMENTS, elementOf, type ElementKey } from '../materiales/elements';
import { roundMoney } from './apu';
import { missingRows } from './summary';

/** The rows of one building element (fundaciones, muros...), the grouping the project already has in Materiales. */
export type BudgetGroup = {
  /** Stable id of the group, also the key its folded state is kept under. */
  id: ElementKey;
  label: string;
  rows: ItemRow[];
};

/**
 * The rows split by element, in the order of the elements and, inside each, in the order of the itemizado. The
 * element of a condition is the one chosen in Materiales or the one its name says. Elements with no rows are left out.
 */
export function groupRows(rows: readonly ItemRow[], chosen: Readonly<Record<string, ElementKey>>): BudgetGroup[] {
  const byElement = new Map<ElementKey, ItemRow[]>();
  for (const row of rows) {
    const element = elementOf(row.conditionId, row.name, chosen);
    byElement.set(element, [...(byElement.get(element) ?? []), row]);
  }
  return ELEMENTS.filter((element) => byElement.has(element)).map((element) => ({
    id: element,
    label: ELEMENT_LABEL[element],
    rows: byElement.get(element) ?? [],
  }));
}

export type GroupSubtotal = {
  /** Sum of the rows of the group that have a price, rounded to what the currency shows. */
  amount: number;
  /** Rows left out of it (pending or without price). The subtotal is partial while there is any. */
  missing: number;
};

export function groupSubtotal(group: Pick<BudgetGroup, 'rows'>, prices: Prices, currency: Currency): GroupSubtotal {
  const summary = summarize(group.rows, prices);
  return { amount: roundMoney(summary.directCost, currency), missing: missingRows(summary) };
}

/** The subtotal of a group in the words of the screen: "Subtotal" or "Subtotal parcial". */
export function subtotalLabel(missing: number): string {
  return missing > 0 ? 'Subtotal parcial' : 'Subtotal';
}

/** Rows of the groups in display order. */
export const flattenGroups = (groups: readonly BudgetGroup[]): ItemRow[] => groups.flatMap((group) => group.rows);

/** The number of the row before the first of each group: the rows are numbered 1, 2, 3 across all the groups. */
export function startNumbers(groups: readonly Pick<BudgetGroup, 'rows'>[]): number[] {
  const starts: number[] = [];
  let count = 0;
  for (const group of groups) {
    starts.push(count);
    count += group.rows.length;
  }
  return starts;
}
