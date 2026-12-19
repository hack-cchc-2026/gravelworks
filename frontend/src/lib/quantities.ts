import { UOM_LABEL } from '../domain/quantityMatrix';

/** What a quantity shows when the backend did not measure it. Never 0, never a number. */
export const NOT_MEASURED = '—';

const METRIC_DECIMALS = 2;

/** Decimals per unit: metric with two, square yards with one, everything else whole. */
const DECIMALS_BY_UOM: Record<string, number> = {
  LM: METRIC_DECIMALS,
  SM: METRIC_DECIMALS,
  M3: METRIC_DECIMALS,
  SY: 1,
};

const formatters = new Map<number, Intl.NumberFormat>();

function formatter(decimals: number): Intl.NumberFormat {
  let found = formatters.get(decimals);
  if (!found) {
    found = new Intl.NumberFormat('es-CL', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
    formatters.set(decimals, found);
  }
  return found;
}

/** Decimals a quantity of this unit is shown with. An unknown unit (even one named like an Object member) is whole. */
export function quantityDecimals(uom: string): number {
  return Object.hasOwn(DECIMALS_BY_UOM, uom) ? DECIMALS_BY_UOM[uom] : 0;
}

// Same rounding as the screen (Intl: half away from zero on the decimal text, so 1.005 is 1.01),
// written so it can be read back as a number. Subtotals use this, so they match what is shown.
const roundings = new Map<number, Intl.NumberFormat>();

/** The quantity rounded as it is shown (2 decimals for m, m² and m³; whole units for counts). */
export function roundQuantity(value: number, uom: string): number {
  const decimals = quantityDecimals(uom);
  let rounding = roundings.get(decimals);
  if (!rounding) {
    rounding = new Intl.NumberFormat('en-US', { useGrouping: false, minimumFractionDigits: decimals, maximumFractionDigits: decimals });
    roundings.set(decimals, rounding);
  }
  // `|| 0` turns a negative zero into a plain zero.
  return Number(rounding.format(value)) || 0;
}

/**
 * A quantity as the backend returned it, ready to show: "88,40 m", "5 un".
 * The frontend only formats; it never computes a quantity.
 */
/** The number alone, for tables that show the unit in its own column: "167,64". */
export function formatQuantityValue(value: number | null, uom: string): string {
  if (value === null || !Number.isFinite(value)) return NOT_MEASURED;
  // Format the rounded value, so what is shown and what is multiplied by the price are the same number
  // (a tiny negative becomes plain zero, never "-0,00").
  return formatter(quantityDecimals(uom)).format(roundQuantity(value, uom));
}

export function formatQuantity(value: number | null, uom: string): string {
  if (value === null || !Number.isFinite(value)) return NOT_MEASURED;
  return `${formatQuantityValue(value, uom)} ${UOM_LABEL[uom] ?? uom}`;
}

const REASON_TEXT: Record<string, string> = {
  missing_scale: 'Falta fijar la escala',
  missing_dimension: 'Falta una dimensión',
  invalid_scale: 'Escala no válida',
  invalid_dpi: 'Escala no válida',
  invalid_geometry: 'Forma no válida',
};

/** Why a quantity was not measured, by the `reason` code of the API. */
export function measurementReasonText(reason: string | null): string {
  return (reason && REASON_TEXT[reason]) || 'Sin medir';
}
