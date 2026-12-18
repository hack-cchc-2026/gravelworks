import type { Condition, ConditionKind, Page, QuantityTotal, TakeoffResponse } from '../api/types';
import { quantityLabel } from '../conditions/catalog';
import { qkey as specKey } from '../domain/quantityMatrix';
import { measurementReasonText, roundQuantity } from '../lib/quantities';
import { priceKey, type Prices } from './prices';

export type SheetRef = { id: string; name: string };

/** One line of the itemizado: one quantity of one condition, with where it was measured. */
export type ItemRow = {
  /** `priceKey(conditionId, qkey)`: also the key of its price. */
  key: string;
  conditionId: string;
  name: string;
  color: string;
  kind: ConditionKind;
  qkey: string;
  /** Name of the quantity ("Superficie (una cara)"), to tell apart the rows of a condition with several. */
  quantityName: string;
  uom: string;
  /** As the backend returned it. `null` is not measured, never zero. */
  value: number | null;
  /** Sheets where this condition was measured, in sheet order. */
  sheets: SheetRef[];
  /** Why the row cannot be priced yet ("Falta fijar la escala en A-102"), or `null` when it is complete. */
  pending: string | null;
};

export type RowsInput = {
  conditions: Condition[];
  totals: QuantityTotal[];
  /** Ready sheets, in sheet order. */
  pages: Page[];
  /** Takeoff of each sheet by page id. A sheet that is not here yet counts as unknown, not as empty. */
  takeoffs: ReadonlyMap<string, TakeoffResponse>;
};

/** "Falta fijar la escala en A-102, A-103". Several reasons are joined with ". ". */
export function pendingText(reasons: ReadonlyMap<string, string[]>): string {
  const parts: string[] = [];
  for (const [reason, sheetNames] of reasons) {
    const text = measurementReasonText(reason === '' ? null : reason);
    parts.push(sheetNames.length > 0 ? `${text} en ${sheetNames.join(', ')}` : text);
  }
  return parts.join('. ');
}

/** The rows of the itemizado, in the order of the conditions and, inside each, of its quantities. */
export function buildRows({ conditions, totals, pages, takeoffs }: RowsInput): ItemRow[] {
  const totalByKey = new Map(totals.map((total) => [priceKey(total.condition_id, total.qkey), total]));
  const rows: ItemRow[] = [];

  for (const condition of conditions) {
    for (const spec of condition.quantities) {
      const key = specKey(spec);
      const rowKey = priceKey(condition.id, key);
      const total = totalByKey.get(rowKey);

      const measured: SheetRef[] = [];
      const reasons = new Map<string, string[]>();
      for (const page of pages) {
        const takeoff = takeoffs.get(page.id);
        // A sheet where the condition has no shapes has nothing to measure, whatever its scale says.
        if (!takeoff?.shapes.some((shape) => shape.condition_id === condition.id)) continue;
        const measurement = takeoff.measurements.find((m) => m.condition_id === condition.id && m.qkey === key);
        const ref = { id: page.id, name: page.name };
        if (measurement && measurement.value !== null) {
          measured.push(ref);
        } else {
          const reason = measurement?.reason ?? '';
          reasons.set(reason, [...(reasons.get(reason) ?? []), page.name]);
        }
      }

      const value = total?.total ?? null;
      let pending: string | null = null;
      if (reasons.size > 0) pending = pendingText(reasons);
      else if (value === null || (total?.unmeasured_pages ?? 0) > 0) pending = pendingText(new Map([['', []]]));

      rows.push({
        key: rowKey,
        conditionId: condition.id,
        name: condition.name,
        color: condition.color,
        kind: condition.kind,
        qkey: key,
        quantityName: quantityLabel(spec.type),
        uom: spec.uom,
        value,
        sheets: measured,
        pending,
      });
    }
  }
  return rows;
}

/**
 * Shown quantity times unit price, so the subtotal checks out by hand (167,64 × 15.000 = 2.514.600).
 * `null` when the row is pending or has no price: it adds nothing.
 */
export function subtotalOf(row: ItemRow, prices: Prices): number | null {
  const price = prices[row.key];
  if (row.pending !== null || row.value === null || price === undefined) return null;
  return roundQuantity(row.value, row.uom) * price;
}

export type Summary = {
  /** Sum of the subtotals of the rows that have one. */
  directCost: number;
  /** Rows that cannot be priced yet and so are left out of the cost. */
  pendingRows: number;
  /** Complete rows that still have no price. */
  unpricedRows: number;
};

export function summarize(rows: readonly ItemRow[], prices: Prices): Summary {
  let directCost = 0;
  let pendingRows = 0;
  let unpricedRows = 0;
  for (const row of rows) {
    if (row.pending !== null) {
      pendingRows += 1;
      continue;
    }
    const subtotal = subtotalOf(row, prices);
    if (subtotal === null) unpricedRows += 1;
    else directCost += subtotal;
  }
  return { directCost, pendingRows, unpricedRows };
}

/** "1 fila pendiente" / "3 filas pendientes". */
export function pendingNotice(pendingRows: number): string {
  return pendingRows === 1
    ? 'El costo directo no incluye 1 fila pendiente.'
    : `El costo directo no incluye ${pendingRows} filas pendientes.`;
}
