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

/**
 * A quantity as the backend returned it, ready to show: "88,40 m", "5 un".
 * The frontend only formats; it never computes a quantity.
 */
export function formatQuantity(value: number | null, uom: string): string {
  if (value === null || !Number.isFinite(value)) return NOT_MEASURED;
  const decimals = DECIMALS_BY_UOM[uom] ?? 0;
  // A tiny negative rounds to zero and would be written "-0,00": show plain zero.
  const shown = Number(value.toFixed(decimals)) === 0 ? 0 : value;
  return `${formatter(decimals).format(shown)} ${UOM_LABEL[uom] ?? uom}`;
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
