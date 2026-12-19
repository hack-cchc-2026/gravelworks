import type { Page } from '../api/types';
import { sheetCode, sheetRevision } from '../comparar/pairs';

/** The sheet as the plans block shows it: its code and, when the name has one, its revision. */
export function sheetLabel(page: Page): { code: string; revision: string | null } {
  const code = page.name.trim().split(/\s+/)[0] ?? '';
  const revision = sheetRevision(page.name);
  return { code, revision: revision === null ? null : revision.toUpperCase() };
}

/**
 * Sheets that a newer revision of the same code has overtaken and that nobody marked as replaced yet: the older ones of
 * a code that has two or more revisions. Marking them is done in Versiones, so the alert leads there.
 */
export function sheetsWithNewRevision(pages: readonly Page[], superseded: readonly string[]): Page[] {
  const groups = new Map<string, { page: Page; order: number }[]>();
  pages.forEach((page, order) => {
    const code = sheetCode(page.name);
    if (code !== '') groups.set(code, [...(groups.get(code) ?? []), { page, order }]);
  });
  const old: Page[] = [];
  for (const group of groups.values()) {
    const revisions = group.map((entry) => sheetRevision(entry.page.name));
    // Two sheets with the same code and no revision written are not revisions of each other.
    if (group.length < 2 || revisions.every((revision) => revision === null)) continue;
    const sorted = [...group].sort((a, b) => {
      const revA = sheetRevision(a.page.name);
      const revB = sheetRevision(b.page.name);
      if (revA !== revB) return (revA ?? '').localeCompare(revB ?? '', 'es', { numeric: true });
      return a.order - b.order;
    });
    for (const entry of sorted.slice(0, -1)) if (!superseded.includes(entry.page.id)) old.push(entry.page);
  }
  return old;
}
