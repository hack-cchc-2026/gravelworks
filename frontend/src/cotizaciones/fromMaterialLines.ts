import { errorMessage } from '../api';
import { useItemizado } from '../itemizado/useItemizado';
import { buildMaterialLines, type MaterialListLine } from '../materiales/materialLines';
import { useMateriales } from '../materiales/store';
import { newId, type QuoteItem } from './model';

/**
 * Items for a «Materiales» request out of the materials list of the project (`buildMaterialLines`). The quantity is what
 * the list says to buy, waste included; a line whose quantity is not measured keeps it unknown (never zero), and one
 * without specification keeps it empty, so the item shows «Falta especificar».
 */
export function itemsFromMaterialLines(lines: readonly MaterialListLine[]): QuoteItem[] {
  return lines.map((line) => ({
    id: newId('item'),
    description: line.material,
    spec: line.specified ? line.specification : '',
    unit: line.unit,
    quantity: line.total !== null && Number.isFinite(line.total) && line.total > 0 ? line.total : null,
    link: null,
  }));
}

/** Whether an item of the request already is this line of the list: same material, specification and unit. */
export function hasLine(items: readonly QuoteItem[], line: MaterialListLine): boolean {
  const spec = line.specified ? line.specification : '';
  const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
  return items.some((item) => same(item.description, line.material) && same(item.spec, spec) && item.unit === line.unit);
}

/** The materials list of the project, from the same inputs as the Materiales tab. Mount it only when it is needed. */
export function useMaterialLines(projectId: string) {
  const itemizado = useItemizado(projectId);
  const saved = useMateriales(projectId);
  const lines = buildMaterialLines({ rows: itemizado.rows, items: saved.items, losses: saved.losses, elements: saved.elements });
  return { lines, isLoading: itemizado.isLoading, error: itemizado.error === null ? null : errorMessage(itemizado.error), refetch: itemizado.refetch };
}
