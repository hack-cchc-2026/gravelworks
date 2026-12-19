import { UOM_LABEL } from '../../domain/quantityMatrix';
import { roundQuantity } from '../../lib/quantities';
import type { Prices } from '../prices';
import type { ItemRow } from '../rows';
import { sameUnit } from './match';
import type { TenderRow } from './columns';

/** What a row of the licitación points to. */
export type TenderLink =
  /** A measured quantity of the project. `auto` is true while it is the app's proposal and nobody confirmed it. */
  | { kind: 'row'; key: string; auto?: boolean }
  /** A number the person wrote, for what the plan does not measure. */
  | { kind: 'manual'; value: number | null };

export type TenderState = {
  /** Names of the original columns, in order. */
  headers: string[];
  rows: TenderRow[];
  /** By row id. A row with no entry is not linked. */
  links: Record<string, TenderLink>;
  /** Unit price of the rows with a manual quantity, by row id. A linked row uses the price of its partida. */
  manualPrices: Record<string, number>;
};

/** A difference bigger than this share of the mandante's quantity is flagged. */
export const REFERENCE_TOLERANCE = 0.1;

export type Line = {
  row: TenderRow;
  /** The itemizado row it is linked to, when it still exists. */
  linked: ItemRow | null;
  manual: boolean;
  /** The link is still the app's proposal. */
  autoLink: boolean;
  /** No link, or a link to a partida that is not there any more. */
  unlinked: boolean;
  /** The measured quantity as shown (rounded), or `null` when there is none yet. */
  quantity: number | null;
  /** Written unit of the linked quantity ("m²"); empty for a manual one. */
  quantityUnit: string;
  /** Why the linked quantity is not complete ("Falta fijar la escala en A-102"). */
  pending: string | null;
  unitMismatch: boolean;
  /** Measured minus the mandante's, and as a share of it. `null` when either side is missing. */
  difference: number | null;
  differenceShare: number | null;
  bigDifference: boolean;
  price: number | undefined;
  subtotal: number | null;
};

export function lineOf(row: TenderRow, state: Pick<TenderState, 'links' | 'manualPrices'>, items: ReadonlyMap<string, ItemRow>, prices: Prices): Line {
  const link = state.links[row.id];
  const linked = link?.kind === 'row' ? (items.get(link.key) ?? null) : null;
  const manual = link?.kind === 'manual';
  const unlinked = !linked && !manual;

  let quantity: number | null = null;
  let quantityUnit = '';
  let pending: string | null = null;
  if (linked) {
    quantityUnit = UOM_LABEL[linked.uom] ?? linked.uom;
    pending = linked.pending;
    if (linked.pending === null && linked.value !== null) quantity = roundQuantity(linked.value, linked.uom);
  } else if (link?.kind === 'manual') {
    quantity = link.value === null ? null : roundQuantity(link.value, 'SM');
  }

  const price = linked ? prices[linked.key] : manual ? state.manualPrices[row.id] : undefined;
  const subtotal = quantity === null || price === undefined ? null : quantity * price;

  let difference: number | null = null;
  let differenceShare: number | null = null;
  let bigDifference = false;
  if (quantity !== null && row.reference !== null) {
    difference = roundQuantity(quantity - row.reference, 'SM');
    if (row.reference !== 0) differenceShare = difference / row.reference;
    bigDifference = row.reference === 0 ? difference !== 0 : Math.abs(difference / row.reference) > REFERENCE_TOLERANCE;
  }

  return {
    row,
    linked,
    manual,
    autoLink: linked !== null && link?.kind === 'row' && link.auto === true,
    unlinked,
    quantity,
    quantityUnit,
    pending,
    unitMismatch: linked !== null && !sameUnit(row.unit, quantityUnit),
    difference,
    differenceShare,
    bigDifference,
    price,
    subtotal,
  };
}

export type Totals = {
  /** Sum of the subtotals: the direct cost of the licitación. */
  directCost: number;
  /** Rows to price (no titles). */
  priced: number;
  linked: number;
  unlinked: number;
  /** Linked or manual rows that still add nothing: no price, or a quantity that is not measured. */
  incomplete: number;
};

export function totalsOf(lines: readonly Line[]): Totals {
  const totals: Totals = { directCost: 0, priced: 0, linked: 0, unlinked: 0, incomplete: 0 };
  for (const line of lines) {
    if (line.row.title) continue;
    totals.priced += 1;
    if (line.unlinked) {
      totals.unlinked += 1;
      continue;
    }
    totals.linked += 1;
    if (line.subtotal === null) totals.incomplete += 1;
    else totals.directCost += line.subtotal;
  }
  return totals;
}
