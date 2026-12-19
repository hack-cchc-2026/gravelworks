import type { Answer } from '../list';
import type { Aclaracion } from './store';

/** The aclaraciones that answer each consulta, by the id of the consulta, oldest answer first. */
export function answersByQuery(items: readonly Aclaracion[]): Map<string, Answer[]> {
  const found = new Map<string, Answer[]>();
  const ordered = [...items].sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt));
  for (const item of ordered) {
    if (item.queryId === null) continue;
    const list = found.get(item.queryId) ?? [];
    list.push({ id: item.id, reference: item.reference, stillOpen: item.stillOpen });
    found.set(item.queryId, list);
  }
  return found;
}
