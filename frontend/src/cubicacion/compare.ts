import type { CubicacionItem } from '../api/cubicacion';

export type ItemField = 'quantity' | 'unit' | 'status' | 'scope' | 'description';

export type ItemChange = { id: string; before: CubicacionItem; after: CubicacionItem; fields: ItemField[] };

export type RevisionDiff = { added: CubicacionItem[]; removed: CubicacionItem[]; changed: ItemChange[] };

const FIELDS: ItemField[] = ['quantity', 'unit', 'status', 'scope', 'description'];

/** What changed from the parent to the child, matched by the stable id of each partida (never by its position). */
export function compareRevisions(parent: readonly CubicacionItem[], child: readonly CubicacionItem[]): RevisionDiff {
  const before = new Map(parent.map((item) => [item.id, item]));
  const after = new Map(child.map((item) => [item.id, item]));
  const changed: ItemChange[] = [];
  for (const item of child) {
    const old = before.get(item.id);
    if (!old) continue;
    const fields = FIELDS.filter((field) => (old[field] ?? null) !== (item[field] ?? null));
    if (fields.length > 0) changed.push({ id: item.id, before: old, after: item, fields });
  }
  return {
    added: child.filter((item) => !before.has(item.id)),
    removed: parent.filter((item) => !after.has(item.id)),
    changed,
  };
}

export const isEmptyDiff = (diff: RevisionDiff): boolean => diff.added.length + diff.removed.length + diff.changed.length === 0;
