import type { CubicacionItem, CubicacionItemStatus } from '../api/cubicacion';
import type { ItemOut, StudyApproval, StudyInclusion } from '../api/estudio';
import { itemCode } from './format';

/**
 * One row of the result: the partida of the agent's revision (contract 03) next to the same partida of the study
 * (contract 04), matched by code (`source_item_id`, else `id`, against `ItemOut.code`), never by description.
 * Either side may be missing: a study partida the revision did not deliver, or a result partida the study lacks.
 */
export type StudyRow = {
  code: string;
  item: CubicacionItem | null;
  study: ItemOut | null;
  chapter: string;
};

export type ChapterGroup = { chapter: string; rows: StudyRow[] };

/** What a row with no chapter (or a study not loaded) is grouped under. */
export const NO_CHAPTER = 'Sin capítulo';

/** The technical status of a row: the agent's; a study partida the revision did not deliver is pending. */
export const technicalStatus = (row: StudyRow): CubicacionItemStatus => row.item?.status ?? 'pending';

/** Verified = backed by a measurement or a formula. Partial, estimated and pending need a person's eye. */
export const isVerified = (status: CubicacionItemStatus): boolean => status === 'measured' || status === 'calculated';

/** Whether the row says something is missing (in the result or in the study). */
export function hasMissing(row: StudyRow): boolean {
  if (technicalStatus(row) === 'pending') return true;
  if ((row.item?.missing_information?.length ?? 0) > 0) return true;
  return false;
}

/**
 * Rows in the order of the study (its `position`), grouped by chapter in the order chapters first appear. Result
 * partidas the study does not have go last, in their own order, under «Sin capítulo».
 */
export function joinStudy(items: readonly CubicacionItem[], study: readonly ItemOut[] | undefined): ChapterGroup[] {
  const byCode = new Map(items.map((item) => [itemCode(item), item]));
  const rows: StudyRow[] = [];
  const used = new Set<string>();
  for (const entry of [...(study ?? [])].sort((a, b) => a.position - b.position)) {
    const item = byCode.get(entry.code) ?? null;
    if (item) used.add(entry.code);
    rows.push({ code: entry.code, item, study: entry, chapter: entry.chapter?.trim() || NO_CHAPTER });
  }
  for (const item of items) {
    const code = itemCode(item);
    if (!used.has(code)) rows.push({ code, item, study: null, chapter: NO_CHAPTER });
  }
  const groups: ChapterGroup[] = [];
  const index = new Map<string, ChapterGroup>();
  for (const row of rows) {
    let group = index.get(row.chapter);
    if (!group) {
      group = { chapter: row.chapter, rows: [] };
      index.set(row.chapter, group);
      groups.push(group);
    }
    group.rows.push(row);
  }
  // «Sin capítulo» always last, so the chapters of the item list read first.
  const none = groups.findIndex((group) => group.chapter === NO_CHAPTER);
  if (none >= 0 && none < groups.length - 1) groups.push(...groups.splice(none, 1));
  return groups;
}

/** The filters of the result. Approval and inclusion are separate; `null` = any. */
export type StudyFilters = {
  status: CubicacionItemStatus | null;
  approval: StudyApproval | null;
  inclusion: StudyInclusion | null;
  missingOnly: boolean;
};

export const NO_FILTERS: StudyFilters = { status: null, approval: null, inclusion: null, missingOnly: false };

export const isFiltered = (filters: StudyFilters): boolean =>
  filters.status !== null || filters.approval !== null || filters.inclusion !== null || filters.missingOnly;

/** A row with no study partida has no decision: it only passes when approval and inclusion are «any». */
export function matches(row: StudyRow, filters: StudyFilters): boolean {
  if (filters.status !== null && technicalStatus(row) !== filters.status) return false;
  if (filters.approval !== null && row.study?.review.approval !== filters.approval) return false;
  if (filters.inclusion !== null && row.study?.review.inclusion !== filters.inclusion) return false;
  if (filters.missingOnly && !hasMissing(row)) return false;
  return true;
}

/** The groups with only the rows that pass, dropping empty chapters. */
export function filterGroups(groups: readonly ChapterGroup[], filters: StudyFilters): ChapterGroup[] {
  if (!isFiltered(filters)) return [...groups];
  return groups.map((group) => ({ ...group, rows: group.rows.filter((row) => matches(row, filters)) })).filter((group) => group.rows.length > 0);
}

export const rowCount = (groups: readonly ChapterGroup[]): number => groups.reduce((total, group) => total + group.rows.length, 0);

/** What a run covered and with what backing (INI-108): CoverageSummary says this first, before the counts by status. */
export function coverageOf(rows: readonly StudyRow[]) {
  const covered = rows.filter((row) => technicalStatus(row) !== 'pending');
  return {
    total: rows.length,
    covered: covered.length,
    /** Covered partidas whose quantity cites at least one source (a sheet, the specs, the itemizado). */
    cited: covered.filter((row) => (row.item?.evidence_ids.length ?? 0) > 0).length,
    verified: rows.filter((row) => isVerified(technicalStatus(row))).length,
    estimated: rows.filter((row) => technicalStatus(row) === 'estimated').length,
    partial: rows.filter((row) => technicalStatus(row) === 'partial').length,
    pending: rows.length - covered.length,
  };
}
