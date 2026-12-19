import type { MaterialEstimate } from '../materiales/store';
import { STEEL, type ConcreteGrade } from './assumptions';
import type { Predesign } from './predesign';

/** The id Materiales keeps these estimates under: the module that wrote them. */
export const ESTIMATE_SOURCE = 'estructura';

export type EstimateLine = Omit<MaterialEstimate, 'source'>;

/**
 * The quantities of the pre-design as lines for Materiales: concrete, steel and formwork of each element. An element
 * with nothing to build adds no line. Materiales marks them «Predimensionado»; they never replace a measured line.
 */
export function estimateLines(result: Predesign, grade: ConcreteGrade): EstimateLine[] {
  const lines: EstimateLine[] = [];
  for (const item of result.elements) {
    const add = (material: string, spec: string, unit: EstimateLine['unit'], quantity: number) => {
      if (quantity > 0) lines.push({ id: `${item.element}|${material}`, element: item.element, material, grade: spec, unit, quantity: Math.round(quantity * 100) / 100 });
    };
    add('Hormigón', grade, 'm³', item.concrete);
    add('Acero de refuerzo', STEEL.name, 'kg', item.steel);
    add('Moldaje', 'Contacto', 'm²', item.formwork);
  }
  return lines;
}
