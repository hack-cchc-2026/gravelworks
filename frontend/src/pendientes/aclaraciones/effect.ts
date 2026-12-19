import type { Condition, QuantityTotal } from '../../api/types';
import { quantityLabel, type DimensionColumn } from '../../conditions/catalog';
import { qkey as specKey } from '../../domain/quantityMatrix';
import { priceKey, type Prices } from '../../itemizado/prices';
import { roundQuantity } from '../../lib/quantities';
import { NEEDS } from '../detect';
import type { Enlace, Snapshot } from './store';

/**
 * What an aclaración changes in a partida, before and after, with its effect on the direct cost.
 *
 * The frontend never measures: the quantities of a partida come from the backend (`listQuantities`). The "after" of a
 * dimension that changes is the "before" scaled by how much the factor of that dimension changes (`dimensionFactor`),
 * so no unit is converted and no geometry is redone: the same new value in the partida makes the backend return it.
 */

type Dims = Pick<Condition, DimensionColumn>;

const positive = (value: number | null): number | null => (value !== null && value > 0 ? value : null);

/** Quantities of a count that add two dimensions (the perimeter of the base) instead of multiplying them. */
const ADDS_BASE = new Set(['countPerimeter', 'surfaceAreaAllSides']);

/**
 * The part of a quantity that depends on the dimensions of the partida: the product of the ones it needs
 * (`NEEDS`, the same table that tells a pending which dimension is missing). The length or area that comes from the
 * drawing is the same before and after, so it cancels out when two factors are compared. `1` when the quantity does
 * not use a dimension; `null` when one it needs is missing (the quantity could not be measured).
 */
export function dimensionFactor(kind: Condition['kind'], type: string, dims: Dims): number | null {
  const needs = NEEDS[kind][type];
  if (!needs || needs.length === 0) return 1;
  // A count with no depth takes its width as depth, like the backend.
  const valueOf = (column: DimensionColumn): number | null =>
    column === 'depth_in' && kind === 'count' ? (positive(dims.depth_in) ?? positive(dims.width_in)) : positive(dims[column]);
  const values = needs.map(valueOf);
  if (values.some((value) => value === null)) return null;

  if (kind === 'count' && ADDS_BASE.has(type)) {
    const width = valueOf('width_in');
    const depth = valueOf('depth_in');
    const height = valueOf('height_in');
    if (width === null || depth === null) return null;
    if (type === 'countPerimeter') return width + depth;
    return height === null ? null : (width + depth) * height;
  }
  return (values as number[]).reduce((product, value) => product * value, 1);
}

/** One quantity of a partida before and after. `null` is unknown, never zero. */
export type QuantityPair = { qkey: string; before: number | null; after: number | null };

/**
 * The quantities of `condition` if `column` were `to` (inches). `after` is `null` when it cannot be known without
 * measuring again: the quantity is not measured yet, part of the partida is unmeasured, or a dimension it needs was
 * missing before.
 */
export function projectQuantities(condition: Condition, column: DimensionColumn, to: number, totals: readonly QuantityTotal[]): QuantityPair[] {
  const next: Condition = { ...condition, [column]: to };
  return condition.quantities.map((spec) => {
    const key = specKey(spec);
    const total = totals.find((item) => item.condition_id === condition.id && item.qkey === key);
    const before = total?.total ?? null;
    const complete = total !== undefined && before !== null && total.unmeasured_pages === 0;
    let after: number | null = null;
    if (complete) {
      const was = dimensionFactor(condition.kind, spec.type, condition);
      const will = dimensionFactor(condition.kind, spec.type, next);
      if (was !== null && will !== null && was > 0) after = before * (will / was);
    }
    return { qkey: key, before, after };
  });
}

export type EffectRow = {
  qkey: string;
  /** "Volumen", to tell apart the rows of a partida with several quantities. */
  quantityName: string;
  uom: string;
  before: number | null;
  after: number | null;
  /** After minus before, from the quantities as they are shown. `null` when either is unknown. */
  diff: number | null;
  /** Of the shown "before"; `null` when it is zero or unknown. */
  percent: number | null;
  /** The unit price of the row, if it has one. */
  price: number | null;
  /** The change in direct cost: shown after minus shown before, times the price (like the subtotal of the itemizado). */
  costDelta: number | null;
};

export type Effect = {
  rows: EffectRow[];
  /** Sum of the rows that have a cost. `null` when none has: no price, or nothing known. */
  costDelta: number | null;
};

/** Adds names, differences and cost to the quantities of a partida. */
export function effectOf(condition: Condition, pairs: readonly QuantityPair[], prices: Prices): Effect {
  const rows = pairs.flatMap((pair): EffectRow[] => {
    const spec = condition.quantities.find((item) => specKey(item) === pair.qkey);
    if (!spec) return [];
    const before = pair.before === null ? null : roundQuantity(pair.before, spec.uom);
    const after = pair.after === null ? null : roundQuantity(pair.after, spec.uom);
    const diff = before !== null && after !== null ? roundQuantity(after - before, spec.uom) : null;
    const price = prices[priceKey(condition.id, pair.qkey)] ?? null;
    return [
      {
        qkey: pair.qkey,
        quantityName: quantityLabel(spec.type),
        uom: spec.uom,
        before: pair.before,
        after: pair.after,
        diff,
        percent: before !== null && before !== 0 && diff !== null ? (diff / before) * 100 : null,
        price,
        costDelta: diff !== null && price !== null ? diff * price : null,
      },
    ];
  });
  const priced = rows.filter((row) => row.costDelta !== null);
  return { rows, costDelta: priced.length === 0 ? null : priced.reduce((sum, row) => sum + (row.costDelta ?? 0), 0) };
}

/** What one link of an aclaración does to its partida, now. */
export type EnlaceEffect = {
  /** The partida as it is now; `null` when it no longer exists. */
  condition: Condition | null;
  /** Empty for a "Revisar medición" note. */
  effect: Effect;
  /** The dimension today, in inches (`null` if the partida has none). For an applied link, the one it replaced. */
  from: number | null;
};

const NO_EFFECT: Effect = { rows: [], costDelta: null };

/**
 * The effect of a link. Until it is applied it is projected from the totals of the partida; once applied the
 * quantities of the snapshot taken at that moment are used (the totals already include the change). Prices are always
 * the current ones.
 */
export function enlaceEffect(
  link: Enlace,
  conditions: readonly Condition[],
  totals: readonly QuantityTotal[],
  prices: Prices,
): EnlaceEffect {
  const condition = conditions.find((item) => item.id === link.conditionId) ?? null;
  if (link.cambio.kind !== 'dimension' || condition === null) return { condition, effect: NO_EFFECT, from: link.applied?.from ?? null };

  const { column, to } = link.cambio;
  if (link.applied) {
    return { condition, effect: effectOf(condition, link.applied.rows, prices), from: link.applied.from };
  }
  return { condition, effect: effectOf(condition, projectQuantities(condition, column, to, totals), prices), from: condition[column] };
}

/** The snapshot to keep when a link is applied: the quantities as they are right now and what they become. */
export function snapshotOf(effect: EnlaceEffect, at: string): Snapshot {
  return { at, from: effect.from, rows: effect.effect.rows.map((row) => ({ qkey: row.qkey, before: row.before, after: row.after })) };
}

/** Sum of the cost changes of several links; `null` when none of them has a cost. */
export function sumCost(effects: readonly EnlaceEffect[]): number | null {
  const known = effects.map((item) => item.effect.costDelta).filter((value): value is number => value !== null);
  return known.length === 0 ? null : known.reduce((sum, value) => sum + value, 0);
}
