import type { CubicacionItem, Evidence } from '../api/cubicacion';

export type ItemField = 'quantity' | 'unit' | 'status' | 'scope' | 'description' | 'formula' | 'sources';

export type ItemChange = {
  id: string;
  before: CubicacionItem;
  after: CubicacionItem;
  fields: ItemField[];
  /** The sources the evidence of each side cites (ids of `sources`), only when the evidence was given. */
  sources?: { before: string[]; after: string[] };
};

export type RevisionDiff = { added: CubicacionItem[]; removed: CubicacionItem[]; changed: ItemChange[] };

const FIELDS: Exclude<ItemField, 'sources'>[] = ['quantity', 'unit', 'status', 'scope', 'description', 'formula'];

/** The sources an item cites through its evidence, sorted and without repeats. */
export function itemSources(item: CubicacionItem, evidence: readonly Evidence[]): string[] {
  const byId = new Map(evidence.map((entry) => [entry.id, entry]));
  const found = new Set<string>();
  for (const id of item.evidence_ids) {
    const source = byId.get(id)?.source_id;
    if (source) found.add(source);
  }
  return [...found].sort();
}

/**
 * What changed from the parent to the child, matched by the stable id of each partida (never by its position). With
 * the evidence of both revisions it also compares the sources each partida cites.
 */
export function compareRevisions(
  parent: readonly CubicacionItem[],
  child: readonly CubicacionItem[],
  evidence?: { parent: readonly Evidence[]; child: readonly Evidence[] },
): RevisionDiff {
  const before = new Map(parent.map((item) => [item.id, item]));
  const after = new Map(child.map((item) => [item.id, item]));
  const changed: ItemChange[] = [];
  for (const item of child) {
    const old = before.get(item.id);
    if (!old) continue;
    const fields: ItemField[] = FIELDS.filter((field) => (old[field] ?? null) !== (item[field] ?? null));
    let sources: ItemChange['sources'];
    if (evidence) {
      sources = { before: itemSources(old, evidence.parent), after: itemSources(item, evidence.child) };
      if (sources.before.join('\n') !== sources.after.join('\n')) fields.push('sources');
    }
    if (fields.length > 0) changed.push({ id: item.id, before: old, after: item, fields, ...(sources ? { sources } : {}) });
  }
  return {
    added: child.filter((item) => !before.has(item.id)),
    removed: parent.filter((item) => !after.has(item.id)),
    changed,
  };
}

export const isEmptyDiff = (diff: RevisionDiff): boolean => diff.added.length + diff.removed.length + diff.changed.length === 0;
