/**
 * The physical materials list of a project, as plain data: no React, no requests, no prices. The Materiales tab shows
 * it and other tabs (Cotizaciones) can build on it with the same inputs.
 */
import type { ConditionKind } from '../api/types';
import type { ItemRow } from '../itemizado/rows';
import { roundQuantity } from '../lib/quantities';
import { ELEMENTS, elementOf, fold, type ElementKey } from './elements';
import type { MaterialEstimate, MaterialItem, MaterialUnit } from './store';

/** What a material shows as its specification while the attribute it needs is not written. Never guessed. */
export const MISSING_SPEC = 'Falta especificar';

/** Why a declared material adds nothing yet because something is missing in it. */
export type Missing = 'name' | 'rate' | 'base';

export const MISSING_TEXT: Record<Missing, string> = {
  name: 'Falta el material',
  rate: 'Falta el rendimiento',
  base: 'Falta la base',
};

/** Trimmed, with single spaces: how a name or an attribute is shown. */
export const tidy = (text: string): string => text.trim().replace(/\s+/g, ' ');

/**
 * The specification of a material: its grade if structural ("G25"); brand, model and colour if a finish
 * ("Cordillera · Atenas 45×45 · Gris"). `null` when any attribute it needs is empty.
 */
export function specificationOf(item: Pick<MaterialItem, 'kind' | 'grade' | 'brand' | 'model' | 'color'>): string | null {
  const parts = item.kind === 'terminacion' ? [item.brand, item.model, item.color] : [item.grade];
  const shown = parts.map(tidy);
  return shown.some((part) => part === '') ? null : shown.join(' · ');
}

/** One material of one condition, with how much of it that condition asks for. */
export type MaterialUse = {
  item: MaterialItem;
  conditionId: string;
  conditionName: string;
  element: ElementKey;
  /** The quantity of the condition it is measured against, or `null` when the condition no longer has it. */
  base: ItemRow | null;
  /** Shown base quantity × rate. `null` when the use is incomplete or its base is not measured: never a guess. */
  quantity: number | null;
  /** What the person still has to write. `null` when the use is complete. */
  missing: Missing | null;
  /** Why its base is not measured ("Falta fijar la escala en A-102"), or `null`. */
  pending: string | null;
};

/** A condition with the quantities a material can be measured against and the materials it declares. */
export type PartidaUses = {
  conditionId: string;
  name: string;
  color: string;
  kind: ConditionKind;
  element: ElementKey;
  bases: ItemRow[];
  uses: MaterialUse[];
};

export type MaterialLinesInput = {
  /** The quantities of every condition as the backend gives them (the itemizado rows), in condition order. */
  rows: readonly ItemRow[];
  items: readonly MaterialItem[];
  /** Estimated quantities of other modules (Estructura). They make lines of their own, marked as estimates. */
  estimates?: readonly MaterialEstimate[];
  /** Waste in percent by the `key` of a line. */
  losses: Readonly<Record<string, number>>;
  /** Element a condition was moved to, by condition id. The others keep the one their name says. */
  elements: Readonly<Record<string, ElementKey>>;
};

/** How much of a material one element asks for. `null` when a base in that element is not measured. */
export type ElementQuantity = { element: ElementKey; quantity: number | null };

/** One line of the materials list: one material with one specification in one unit. */
export type MaterialListLine = {
  /** Stable key of the line: also the key of its waste. */
  key: string;
  material: string;
  /** The specification, or «Falta especificar». */
  specification: string;
  specified: boolean;
  unit: MaterialUnit;
  /** Sum before waste. `null` when any of its bases is not measured: never a partial sum. */
  quantity: number | null;
  /** Waste in percent; 0 when none is set. */
  loss: number;
  /** Quantity × (1 + waste). `null` with the quantity. */
  total: number | null;
  /** Quantity before waste per element, in the order of `ELEMENTS`, only the elements that use it. */
  byElement: ElementQuantity[];
  /** Names of the conditions that declare it, in condition order and without repeats. */
  partidas: string[];
  /** "Cielo: Falta fijar la escala en A-102". `null` when every base is measured. */
  pending: string | null;
  /** The line is an estimate (a pre-design), not a measure. Never mixed with a measured line. */
  estimated?: boolean;
};

function missingOf(item: MaterialItem, base: ItemRow | null): Missing | null {
  if (tidy(item.name) === '') return 'name';
  if (base === null) return 'base';
  if (item.rate === null) return 'rate';
  return null;
}

/**
 * Each condition with its bases and what each of its materials asks for. A material of a condition that no longer
 * exists is left out. Each quantity is the base as it is shown (rounded like the itemizado) times the rate.
 */
export function buildPartidaUses({ rows, items, elements }: Omit<MaterialLinesInput, 'losses'>): PartidaUses[] {
  const partidas: PartidaUses[] = [];
  const byCondition = new Map<string, PartidaUses>();
  for (const row of rows) {
    let partida = byCondition.get(row.conditionId);
    if (!partida) {
      const element = elementOf(row.conditionId, row.name, elements);
      partida = { conditionId: row.conditionId, name: row.name, color: row.color, kind: row.kind, element, bases: [], uses: [] };
      byCondition.set(row.conditionId, partida);
      partidas.push(partida);
    }
    partida.bases.push(row);
  }

  for (const item of items) {
    const partida = byCondition.get(item.conditionId);
    if (!partida) continue;
    const base = partida.bases.find((row) => row.qkey === item.qkey) ?? null;
    const missing = missingOf(item, base);
    let quantity: number | null = null;
    let pending: string | null = null;
    if (missing === null && base) {
      if (base.pending !== null || base.value === null) pending = base.pending ?? 'Sin medir';
      else if (item.rate !== null) quantity = roundQuantity(base.value, base.uom) * item.rate;
    }
    partida.uses.push({ item, conditionId: partida.conditionId, conditionName: partida.name, element: partida.element, base, quantity, missing, pending });
  }
  return partidas;
}

/**
 * The key of the line a use goes to. The same material, kind, specification and unit share a line; a material
 * without its specification gets a line of its own, because what it really is cannot be known.
 */
function lineKey(item: MaterialItem, specification: string | null): string {
  if (specification === null) return `sin-especificar|${item.id}`;
  return `${fold(item.name)}|${item.kind}|${fold(specification)}|${item.unit}`;
}

type Acc = MaterialListLine & { reasons: string[]; perElement: Map<ElementKey, { sum: number; pending: boolean }> };

/**
 * The physical materials list: one line per material, specification and unit, added up across conditions and broken
 * down by element. Different grades, brands or units never share a line. Without a measured base, the quantity of the
 * line and of its element is `null` (shown «—»), with the reason. Incomplete materials (no name, rate or base) are left
 * out. Lines are sorted by material, then specification (numbers in order), then unit.
 */
export function buildMaterialLines(input: MaterialLinesInput): MaterialListLine[] {
  const lines = new Map<string, Acc>();
  for (const partida of buildPartidaUses(input)) {
    for (const use of partida.uses) {
      if (use.missing !== null) continue;
      const { item } = use;
      const specification = specificationOf(item);
      const key = lineKey(item, specification);
      let line = lines.get(key);
      if (!line) {
        line = {
          key,
          material: tidy(item.name),
          specification: specification ?? MISSING_SPEC,
          specified: specification !== null,
          unit: item.unit,
          quantity: null,
          loss: input.losses[key] ?? 0,
          total: null,
          byElement: [],
          partidas: [],
          pending: null,
          reasons: [],
          perElement: new Map(),
        };
        lines.set(key, line);
      }
      if (!line.partidas.includes(partida.name)) line.partidas.push(partida.name);
      const slot = line.perElement.get(use.element) ?? { sum: 0, pending: false };
      if (use.pending !== null) {
        slot.pending = true;
        const reason = `${partida.name}: ${use.pending}`;
        if (!line.reasons.includes(reason)) line.reasons.push(reason);
      } else if (use.quantity !== null) {
        slot.sum += use.quantity;
      }
      line.perElement.set(use.element, slot);
    }
  }

  const done = [...lines.values()].map(({ reasons, perElement, ...line }): MaterialListLine => {
    const byElement = ELEMENTS.filter((element) => perElement.has(element)).map((element) => {
      const slot = perElement.get(element);
      return { element, quantity: !slot || slot.pending ? null : slot.sum };
    });
    const quantity = reasons.length > 0 ? null : byElement.reduce((sum, part) => sum + (part.quantity ?? 0), 0);
    return {
      ...line,
      byElement,
      quantity,
      total: quantity === null ? null : quantity * (1 + line.loss / 100),
      pending: reasons.length > 0 ? reasons.join('. ') : null,
    };
  });

  const measured = done.sort(
    (a, b) =>
      a.material.localeCompare(b.material, 'es', { sensitivity: 'base' }) ||
      Number(b.specified) - Number(a.specified) ||
      a.specification.localeCompare(b.specification, 'es', { sensitivity: 'base', numeric: true }) ||
      a.unit.localeCompare(b.unit, 'es'),
  );
  return [...measured, ...buildEstimateLines(input.estimates ?? [], input.losses)];
}

/** What an estimated line shows as its source: it says it is not measured. */
export const ESTIMATE_LABEL = 'Predimensionado';

/**
 * The lines of the estimates: one per material, grade and unit, added up across elements, after the measured ones and
 * under keys of their own (`estimado|...`), so they never add to or replace a measured line.
 */
export function buildEstimateLines(estimates: readonly MaterialEstimate[], losses: Readonly<Record<string, number>>): MaterialListLine[] {
  const lines = new Map<string, MaterialListLine>();
  for (const estimate of estimates) {
    const key = `estimado|${fold(estimate.material)}|${fold(estimate.grade)}|${estimate.unit}`;
    let line = lines.get(key);
    if (!line) {
      const loss = losses[key] ?? 0;
      line = { key, material: tidy(estimate.material), specification: tidy(estimate.grade), specified: tidy(estimate.grade) !== '', unit: estimate.unit, quantity: 0, loss, total: 0, byElement: [], partidas: [ESTIMATE_LABEL], pending: null, estimated: true };
      lines.set(key, line);
    }
    line.quantity = (line.quantity ?? 0) + estimate.quantity;
    const part = line.byElement.find((item) => item.element === estimate.element);
    if (part) part.quantity = (part.quantity ?? 0) + estimate.quantity;
    else line.byElement.push({ element: estimate.element, quantity: estimate.quantity });
  }
  for (const line of lines.values()) {
    line.byElement.sort((a, b) => ELEMENTS.indexOf(a.element) - ELEMENTS.indexOf(b.element));
    line.total = (line.quantity ?? 0) * (1 + line.loss / 100);
  }
  return [...lines.values()].sort((a, b) => a.material.localeCompare(b.material, 'es', { sensitivity: 'base' }) || a.unit.localeCompare(b.unit, 'es'));
}
