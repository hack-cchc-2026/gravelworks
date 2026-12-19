import type { Condition, Page, QuantityTotal, TakeoffResponse } from '../api/types';
import { qkey as specKey } from '../domain/quantityMatrix';

/**
 * Project totals made only from the given sheets, the way the backend sums them: the measurements of each sheet
 * where the partida has shapes. A sheet that did not measure it counts as unmeasured, never as zero.
 * It adds up what the backend measured per sheet; it measures nothing itself.
 */
export function totalsOfSheets(
  conditions: readonly Condition[],
  pages: readonly Page[],
  takeoffs: ReadonlyMap<string, TakeoffResponse>,
): QuantityTotal[] {
  const totals: QuantityTotal[] = [];
  for (const condition of conditions) {
    for (const spec of condition.quantities) {
      const key = specKey(spec);
      const total: QuantityTotal = {
        condition_id: condition.id,
        name: condition.name,
        kind: condition.kind,
        qkey: key,
        total: null,
        measured_pages: 0,
        unmeasured_pages: 0,
        warnings: [],
      };
      for (const page of pages) {
        const takeoff = takeoffs.get(page.id);
        if (!takeoff?.shapes.some((shape) => shape.condition_id === condition.id)) continue;
        const measurement = takeoff.measurements.find((m) => m.condition_id === condition.id && m.qkey === key);
        if (!measurement || measurement.value === null) {
          total.unmeasured_pages += 1;
        } else {
          total.total = (total.total ?? 0) + measurement.value;
          total.measured_pages += 1;
          total.warnings.push(...measurement.warnings);
        }
      }
      if (total.total === null && total.unmeasured_pages === 0) total.total = 0;
      totals.push(total);
    }
  }
  return totals;
}
