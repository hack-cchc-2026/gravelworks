import type { ItemRow } from '../itemizado/rows';
import { NOT_MEASURED } from '../lib/quantities';
import { buildMaterialLines, buildPartidaUses, type MaterialLinesInput, type MaterialListLine, type PartidaUses } from './materialLines';
import type { MaterialPatch, MaterialUnit } from './store';

/** What the Materiales tab shows: the list on top, and each condition with the materials it declares. */
export type Materiales = {
  lines: MaterialListLine[];
  partidas: PartidaUses[];
  /** Declared materials that add nothing because something is missing in them (name, rate or base). */
  incomplete: number;
};

export function buildMateriales(input: MaterialLinesInput): Materiales {
  const partidas = buildPartidaUses(input);
  const incomplete = partidas.reduce((count, partida) => count + partida.uses.filter((use) => use.missing !== null).length, 0);
  return { lines: buildMaterialLines(input), partidas, incomplete };
}

/** The unit a new material starts with, from the unit of its base: m³ of volume asks for m³. */
export function defaultUnit(uom: string): MaterialUnit {
  switch (uom) {
    case 'M3':
      return 'm³';
    case 'SM':
      return 'm²';
    case 'LM':
      return 'm';
    default:
      return 'un';
  }
}

/**
 * What changes when a material gets another base. A unit the person never changed follows the new base
 * (m of length becomes m³ of volume); one they chose stays.
 */
export function baseChange(unit: MaterialUnit, base: ItemRow | null, bases: readonly ItemRow[], qkey: string): MaterialPatch {
  const next = bases.find((row) => row.qkey === qkey);
  if (!next || (base !== null && unit !== defaultUnit(base.uom))) return { qkey };
  return { qkey, unit: defaultUnit(next.uom) };
}

/** Units counted in whole pieces show no decimals when the amount is whole. */
const PIECE_UNITS: ReadonlySet<string> = new Set(['un', 'saco', 'gl']);

const formatters = new Map<number, Intl.NumberFormat>();

function formatter(minimum: number): Intl.NumberFormat {
  let found = formatters.get(minimum);
  if (!found) {
    found = new Intl.NumberFormat('es-CL', { minimumFractionDigits: minimum, maximumFractionDigits: 2 });
    formatters.set(minimum, found);
  }
  return found;
}

/** An amount of material, the number alone: "17,68", "24". `null` is «—», never a number. */
export function formatAmount(value: number | null, unit: string): string {
  if (value === null || !Number.isFinite(value)) return NOT_MEASURED;
  const shown = Math.abs(value) < 0.005 ? 0 : value;
  return formatter(PIECE_UNITS.has(unit) ? 0 : 2).format(shown);
}
