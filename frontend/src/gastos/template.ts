import type { GastoGroup, GastoRow, GastoUnit } from './model';

/** The label on every value the template loads. */
export const EXAMPLE_LABEL = 'Ejemplo, ajusta a tu obra';

type TemplateRow = { group: GastoGroup; name: string; quantity: number; unit: GastoUnit; price: number };

/**
 * The gastos generales of a small work in Chile, in pesos. The sueldos are the monthly cost for the company and the
 * quantity is the share of the month each person gives to this work (0,2 is one day in five); the percentages are
 * taken from the direct cost. All of it is an example to adjust: nothing here comes from the bases.
 */
export const GASTOS_TEMPLATE: readonly TemplateRow[] = [
  { group: 'personal', name: 'Administrador de obra (dedicación parcial)', quantity: 0.2, unit: 'mes', price: 2_800_000 },
  { group: 'personal', name: 'Jefe de terreno (dedicación parcial)', quantity: 0.2, unit: 'mes', price: 2_200_000 },
  { group: 'personal', name: 'Prevencionista de riesgos (visitas)', quantity: 0.15, unit: 'mes', price: 1_500_000 },
  { group: 'personal', name: 'Bodeguero (dedicación parcial)', quantity: 0.2, unit: 'mes', price: 950_000 },
  { group: 'personal', name: 'Jornal de aseo (dedicación parcial)', quantity: 0.2, unit: 'mes', price: 750_000 },
  { group: 'faenas', name: 'Instalación de faenas (cierre, letrero, empalmes)', quantity: 1, unit: 'gl', price: 1_500_000 },
  { group: 'faenas', name: 'Arriendo de oficina, bodega y baños', quantity: 1, unit: 'mes', price: 250_000 },
  { group: 'faenas', name: 'Consumos básicos (luz, agua, internet)', quantity: 1, unit: 'mes', price: 100_000 },
  { group: 'garantias', name: 'Boleta de seriedad de la oferta', quantity: 1, unit: '%', price: 0.1 },
  { group: 'garantias', name: 'Boleta de fiel cumplimiento del contrato', quantity: 1, unit: '%', price: 0.5 },
  { group: 'garantias', name: 'Seguro de responsabilidad civil', quantity: 1, unit: '%', price: 0.3 },
  { group: 'ensayos', name: 'Ensayos de hormigón y laboratorio', quantity: 1, unit: 'gl', price: 800_000 },
  { group: 'ensayos', name: 'Ensayos de suelos y compactación', quantity: 1, unit: 'gl', price: 400_000 },
  { group: 'oficina', name: 'Gastos de oficina central', quantity: 1, unit: '%', price: 2 },
];

/** The term the template assumes, in months. */
export const TEMPLATE_MONTHS = 6;

/** The rows of the template. Every row is marked as an example until somebody edits it. */
export function templateRows(makeId: () => string): GastoRow[] {
  return GASTOS_TEMPLATE.map((row) => ({ ...row, id: makeId(), months: row.unit === 'mes' ? TEMPLATE_MONTHS : 0, example: true }));
}
