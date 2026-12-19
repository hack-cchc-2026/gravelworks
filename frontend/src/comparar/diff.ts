import type { Condition, ConditionKind, TakeoffResponse } from '../api/types';
import { quantityLabel } from '../conditions/catalog';
import { qkey as specKey } from '../domain/quantityMatrix';
import { priceKey, type Prices } from '../itemizado/prices';
import { roundQuantity } from '../lib/quantities';

/**
 * How a quantity moved between two sheets.
 * - `added` / `removed`: the partida is drawn only on the new / only on the old sheet.
 * - `pending`: it is drawn but the backend could not measure it on one of them, so there is nothing to compare.
 */
export type ChangeStatus = 'changed' | 'same' | 'added' | 'removed' | 'pending';

export type DiffRow = {
  /** `priceKey(conditionId, qkey)`: also the key of its price. */
  key: string;
  conditionId: string;
  name: string;
  color: string;
  kind: ConditionKind;
  qkey: string;
  quantityName: string;
  uom: string;
  /** Quantity on each sheet, 0 where the partida is not drawn, `null` where it is drawn but not measured. */
  before: number | null;
  after: number | null;
  /** After minus before, from the quantities as shown. `null` when one of them is not measured. */
  diff: number | null;
  /** Diff over before, in percent. `null` without a diff or when before is zero. */
  percent: number | null;
  status: ChangeStatus;
  price: number | undefined;
  /** Diff times unit price: what the change does to the direct cost. `null` without a diff or without a price. */
  effect: number | null;
};

export type DiffInput = {
  conditions: readonly Condition[];
  before: TakeoffResponse;
  after: TakeoffResponse;
  prices: Prices;
};

const drawnOn = (takeoff: TakeoffResponse, conditionId: string): boolean =>
  takeoff.shapes.some((shape) => shape.condition_id === conditionId);

function quantityOn(takeoff: TakeoffResponse, conditionId: string, qkey: string): number | null {
  if (!drawnOn(takeoff, conditionId)) return 0;
  return takeoff.measurements.find((m) => m.condition_id === conditionId && m.qkey === qkey)?.value ?? null;
}

/** One row per quantity of every partida drawn on at least one of the two sheets, in the order of the conditions. */
export function diffTakeoffs({ conditions, before, after, prices }: DiffInput): DiffRow[] {
  const rows: DiffRow[] = [];
  for (const condition of conditions) {
    const onBefore = drawnOn(before, condition.id);
    const onAfter = drawnOn(after, condition.id);
    if (!onBefore && !onAfter) continue;
    for (const spec of condition.quantities) {
      const qkey = specKey(spec);
      const key = priceKey(condition.id, qkey);
      const was = quantityOn(before, condition.id, qkey);
      const now = quantityOn(after, condition.id, qkey);
      const price = prices[key];

      let status: ChangeStatus;
      let diff: number | null = null;
      if (was === null || now === null) {
        status = 'pending';
      } else {
        // Both sides as shown, so the difference checks out by hand (57,10 - 52,30 = 4,80).
        diff = roundQuantity(roundQuantity(now, spec.uom) - roundQuantity(was, spec.uom), spec.uom);
        if (!onBefore) status = 'added';
        else if (!onAfter) status = 'removed';
        else status = diff === 0 ? 'same' : 'changed';
      }
      const shownBefore = was === null ? null : roundQuantity(was, spec.uom);
      const percent = diff !== null && shownBefore !== null && shownBefore !== 0 ? (diff / shownBefore) * 100 : null;

      rows.push({
        key,
        conditionId: condition.id,
        name: condition.name,
        color: condition.color,
        kind: condition.kind,
        qkey,
        quantityName: quantityLabel(spec.type),
        uom: spec.uom,
        before: was,
        after: now,
        diff,
        percent,
        status,
        price,
        effect: diff !== null && price !== undefined ? diff * price : null,
      });
    }
  }
  return rows;
}

export type DiffSummary = {
  /** Sum of the effects: the change in the direct cost, for the rows that have a price. */
  effect: number;
  changedRows: number;
  addedRows: number;
  removedRows: number;
  /** Rows with a different quantity and no unit price: they are in the table but add nothing to the effect. */
  unpricedRows: number;
  pendingRows: number;
};

export function summarizeDiff(rows: readonly DiffRow[]): DiffSummary {
  const summary: DiffSummary = { effect: 0, changedRows: 0, addedRows: 0, removedRows: 0, unpricedRows: 0, pendingRows: 0 };
  for (const row of rows) {
    if (row.status === 'pending') summary.pendingRows += 1;
    if (row.status === 'changed') summary.changedRows += 1;
    if (row.status === 'added') summary.addedRows += 1;
    if (row.status === 'removed') summary.removedRows += 1;
    const moved = row.status === 'changed' || row.status === 'added' || row.status === 'removed';
    if (moved && row.diff !== 0) {
      if (row.effect === null) summary.unpricedRows += 1;
      else summary.effect += row.effect;
    }
  }
  return summary;
}

/** The rows whose quantity moved, or that appear or disappear. */
export const hasChange = (row: DiffRow): boolean => row.status !== 'same';
