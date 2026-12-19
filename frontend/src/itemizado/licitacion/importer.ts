import { buildTenderRows, columnNames, guessColumns, looksLikeHeader, type ColumnMap } from './columns';
import type { TenderLink, TenderState } from './compute';
import { proposeLink, type Candidate } from './match';
import { parseTable } from './parse';

/** A table read from the text, with the app's first guess of its header and columns. */
export type Draft = {
  table: string[][];
  hasHeader: boolean;
  map: ColumnMap;
};

/** Reads pasted or uploaded text. `null` when it holds no cells. */
export function readDraft(text: string): Draft | null {
  const table = parseTable(text);
  if (table.length === 0) return null;
  const hasHeader = looksLikeHeader(table);
  return { table, hasHeader, map: guessColumns(table, hasHeader) };
}

/** A draft can be loaded when it says which column is the description and which the unit. */
export const isComplete = (map: ColumnMap): boolean => map.description !== null && map.unit !== null;

/** The licitación of a draft, with a proposed link on every row that has one. Nothing is linked that is not close. */
export function buildState(draft: Draft, candidates: readonly Candidate[]): TenderState {
  const rows = buildTenderRows(draft.table, draft.hasHeader, draft.map);
  const links: Record<string, TenderLink> = {};
  for (const row of rows) {
    const key = proposeLink(row, candidates);
    if (key !== null) links[row.id] = { kind: 'row', key, auto: true };
  }
  return { headers: columnNames(draft.table, draft.hasHeader, draft.map), rows, links, manualPrices: {} };
}
