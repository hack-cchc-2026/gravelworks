import { newId, type QuoteItem } from './model';

/**
 * Stand-in for the pure function of material lines. `src/materiales/` is not in `dev` yet, so this is the shape this tab
 * needs from it: when it lands, map its lines to this input in one place and nothing else here changes.
 */
export type MaterialLineInput = {
  name: string;
  /** Grade, brand or model, when it is known. */
  grade?: string | null;
  unit: string;
  /** Total to buy, or `null` when it is not known: never zero. */
  quantity: number | null;
};

/** Items for a «Materiales» request out of the material lines of the project. */
export function itemsFromMaterialLines(lines: readonly MaterialLineInput[]): QuoteItem[] {
  return lines
    .filter((line) => line.name.trim() !== '')
    .map((line) => ({
      id: newId('item'),
      description: line.name.trim(),
      spec: line.grade?.trim() ?? '',
      unit: line.unit,
      quantity: line.quantity !== null && Number.isFinite(line.quantity) && line.quantity > 0 ? line.quantity : null,
      link: null,
    }));
}
