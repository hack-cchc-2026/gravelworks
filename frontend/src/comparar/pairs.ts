import type { Page } from '../api/types';

/** The code of a sheet: the first word of its name ("A-101 Planta piso tipo (rev. A)" is "A-101"), in lower case. */
export function sheetCode(name: string): string {
  return (name.trim().split(/\s+/)[0] ?? '').toLowerCase();
}

/** The revision written in a name, "(rev. B)" or "rev C", in lower case. `null` when the name has none. */
export function sheetRevision(name: string): string | null {
  const found = /\brev\.?\s*([a-z0-9]+)/i.exec(name);
  return found ? (found[1] ?? '').toLowerCase() : null;
}

export type ProposedPair = {
  before: Page;
  after: Page;
  /** `true` when both sheets share a code; `false` when there was no such pair and the first two were taken. */
  sameCode: boolean;
};

const byRevision = (a: { page: Page; order: number }, b: { page: Page; order: number }): number => {
  const revA = sheetRevision(a.page.name);
  const revB = sheetRevision(b.page.name);
  if (revA !== null && revB !== null && revA !== revB) return revA.localeCompare(revB, 'es', { numeric: true });
  return a.order - b.order;
};

/**
 * The pair to compare by default: the first code in sheet order that has two or more sheets, its two latest
 * revisions (older one as "before"). Without a repeated code, the first two sheets. `null` with fewer than two sheets.
 */
export function proposePair(pages: readonly Page[]): ProposedPair | null {
  const groups = new Map<string, { page: Page; order: number }[]>();
  pages.forEach((page, order) => {
    const code = sheetCode(page.name);
    if (code === '') return;
    groups.set(code, [...(groups.get(code) ?? []), { page, order }]);
  });
  for (const group of groups.values()) {
    if (group.length < 2) continue;
    const sorted = [...group].sort(byRevision);
    const before = sorted.at(-2);
    const after = sorted.at(-1);
    if (before && after) return { before: before.page, after: after.page, sameCode: true };
  }
  const [first, second] = pages;
  return first && second ? { before: first, after: second, sameCode: false } : null;
}
