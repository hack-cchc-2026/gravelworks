import type { ConditionKind } from '../api/types';
import type { ItemRow } from '../itemizado/rows';
import { NOT_MEASURED, roundQuantity } from '../lib/quantities';
import type { MaterialItem, MaterialPatch, MaterialUnit } from './store';

/** Why a declared material adds nothing yet because something is missing in it. */
export type Missing = 'name' | 'rate' | 'base';

export const MISSING_TEXT: Record<Missing, string> = {
  name: 'Falta el material',
  rate: 'Falta el rendimiento',
  base: 'Falta la base',
};

/** One material of one condition, with how much of it that condition asks for. */
export type MaterialLine = {
  item: MaterialItem;
  /** The quantity of the condition it is measured against, or `null` when the condition no longer has it. */
  base: ItemRow | null;
  /** Shown base quantity × rate. `null` when the line is incomplete or its base is not measured: never a guess. */
  quantity: number | null;
  /** What the person still has to write. `null` when the line is complete. */
  missing: Missing | null;
  /** Why its base is not measured ("Falta fijar la escala en A-102"), or `null`. */
  pending: string | null;
};

/** A condition with the quantities a material can be measured against and the materials it declares. */
export type PartidaMaterials = {
  conditionId: string;
  name: string;
  color: string;
  kind: ConditionKind;
  bases: ItemRow[];
  lines: MaterialLine[];
};

/** One material of the whole project: the same name, grade and unit added up across conditions. */
export type MaterialTotal = {
  /** `materialKey(name, grade, unit)`: also the key of its waste. */
  key: string;
  name: string;
  grade: string;
  unit: MaterialUnit;
  /** Names of the conditions that declare it, in condition order and without repeats. */
  partidas: string[];
  /** Sum before waste. `null` when any of its lines has a base that is not measured: never a partial sum. */
  subtotal: number | null;
  /** Waste in percent; 0 when none is set. */
  loss: number;
  /** Subtotal × (1 + waste). `null` with the subtotal. */
  total: number | null;
  /** "Cielo: Falta fijar la escala en A-102". `null` when every line is measured. */
  pending: string | null;
};

export type Materiales = {
  partidas: PartidaMaterials[];
  totals: MaterialTotal[];
  /** Declared materials that add nothing because something is missing in them. */
  incomplete: number;
};

export type MaterialesInput = {
  /** The itemizado rows: one per quantity of each condition, in condition order. */
  rows: readonly ItemRow[];
  items: readonly MaterialItem[];
  losses: Readonly<Record<string, number>>;
};

/** Trimmed, with single spaces: how a name or grade is shown. */
export const tidy = (text: string): string => text.trim().replace(/\s+/g, ' ');

/** Case, accents and spacing do not make a different material: "Hormigón  g25" is "hormigon g25". */
function fold(text: string): string {
  return tidy(text)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('es-CL');
}

/** The same material is the same name, grade and unit. A different grade or unit is a different material. */
export function materialKey(name: string, grade: string, unit: string): string {
  return `${fold(name)}|${fold(grade)}|${unit}`;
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

function missingOf(item: MaterialItem, base: ItemRow | null): Missing | null {
  if (tidy(item.name) === '') return 'name';
  if (base === null) return 'base';
  if (item.rate === null) return 'rate';
  return null;
}

/**
 * The materials of a project: per condition what it declares, and per material the sum across conditions.
 * Each line is the base quantity as it is shown (rounded like the itemizado) times the rate, so it checks out by hand.
 */
export function buildMateriales({ rows, items, losses }: MaterialesInput): Materiales {
  const partidas: PartidaMaterials[] = [];
  const byCondition = new Map<string, PartidaMaterials>();
  for (const row of rows) {
    let partida = byCondition.get(row.conditionId);
    if (!partida) {
      partida = { conditionId: row.conditionId, name: row.name, color: row.color, kind: row.kind, bases: [], lines: [] };
      byCondition.set(row.conditionId, partida);
      partidas.push(partida);
    }
    partida.bases.push(row);
  }

  let incomplete = 0;
  for (const item of items) {
    // A material of a condition that no longer exists has nowhere to show: it is left out.
    const partida = byCondition.get(item.conditionId);
    if (!partida) continue;
    const base = partida.bases.find((row) => row.qkey === item.qkey) ?? null;
    const missing = missingOf(item, base);
    let quantity: number | null = null;
    let pending: string | null = null;
    if (missing !== null) {
      incomplete += 1;
    } else if (base && (base.pending !== null || base.value === null)) {
      pending = base.pending ?? 'Sin medir';
    } else if (base && base.value !== null && item.rate !== null) {
      quantity = roundQuantity(base.value, base.uom) * item.rate;
    }
    partida.lines.push({ item, base, quantity, missing, pending });
  }

  const totals = new Map<string, MaterialTotal & { reasons: string[] }>();
  for (const partida of partidas) {
    for (const line of partida.lines) {
      if (line.missing !== null) continue;
      const { item } = line;
      const key = materialKey(item.name, item.grade, item.unit);
      let total = totals.get(key);
      if (!total) {
        total = {
          key,
          name: tidy(item.name),
          grade: tidy(item.grade),
          unit: item.unit,
          partidas: [],
          subtotal: 0,
          loss: losses[key] ?? 0,
          total: null,
          pending: null,
          reasons: [],
        };
        totals.set(key, total);
      }
      if (!total.partidas.includes(partida.name)) total.partidas.push(partida.name);
      if (line.pending !== null) {
        const reason = `${partida.name}: ${line.pending}`;
        if (!total.reasons.includes(reason)) total.reasons.push(reason);
      } else if (total.subtotal !== null && line.quantity !== null) {
        total.subtotal += line.quantity;
      }
    }
  }

  const done: MaterialTotal[] = [...totals.values()].map(({ reasons, ...total }) => {
    const subtotal = reasons.length > 0 ? null : total.subtotal;
    return {
      ...total,
      subtotal,
      total: subtotal === null ? null : subtotal * (1 + total.loss / 100),
      pending: reasons.length > 0 ? reasons.join('. ') : null,
    };
  });
  done.sort(
    (a, b) =>
      a.name.localeCompare(b.name, 'es', { sensitivity: 'base' }) ||
      a.grade.localeCompare(b.grade, 'es', { sensitivity: 'base', numeric: true }) ||
      a.unit.localeCompare(b.unit, 'es'),
  );

  return { partidas, totals: done, incomplete };
}

/** Units counted in whole pieces show no decimals when the amount is whole. */
const PIECE_UNITS: ReadonlySet<string> = new Set(['un', 'saco', 'gl']);

const formatters = new Map<string, Intl.NumberFormat>();

function formatter(minimum: number): Intl.NumberFormat {
  const id = String(minimum);
  let found = formatters.get(id);
  if (!found) {
    found = new Intl.NumberFormat('es-CL', { minimumFractionDigits: minimum, maximumFractionDigits: 2 });
    formatters.set(id, found);
  }
  return found;
}

/** An amount of material, the number alone: "17,68", "24". `null` is «—», never a number. */
export function formatAmount(value: number | null, unit: string): string {
  if (value === null || !Number.isFinite(value)) return NOT_MEASURED;
  const shown = Math.abs(value) < 0.005 ? 0 : value;
  return formatter(PIECE_UNITS.has(unit) ? 0 : 2).format(shown);
}
