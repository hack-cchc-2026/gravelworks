import { createContext, useContext } from 'react';
import type { CubicacionRevisionDocument, FeedbackOutcome, ReviewFeedback } from '../api/cubicacion';
import { compareRevisions, type ItemChange, type RevisionDiff } from './compare';

/** What a child revision changed from its parent, read per partida (the same ids in both). */
export type ParentChanges = {
  parentId: string;
  parentNumber: number;
  diff: RevisionDiff;
  /** The outcome of each correction of the parent that the child was asked to incorporate, for one partida. */
  outcomesOf: (itemId: string) => { feedback: ReviewFeedback; status: FeedbackOutcome['status']; reason: string }[];
  changeOf: (itemId: string) => ItemChange | undefined;
  isAdded: (itemId: string) => boolean;
  /** How many corrections the child gave each outcome (contract 03 `feedback_outcomes`). */
  outcomeCounts: Partial<Record<FeedbackOutcome['status'], number>>;
  /** The name of a source document, from the child or the parent. */
  sourceName: (sourceId: string) => string;
};

/** Provided by the agent revision's view, so the partida detail can say what changed without threading props down the table. */
export const ParentChangesContext = createContext<ParentChanges | null>(null);

export const useParentChanges = (): ParentChanges | null => useContext(ParentChangesContext);

/** The child next to its parent, matched by the id of each partida, with the corrections the child reports on. */
export function buildParentChanges(
  parentId: string,
  parentNumber: number,
  parent: CubicacionRevisionDocument,
  child: CubicacionRevisionDocument,
  feedback: readonly ReviewFeedback[],
): ParentChanges {
  const diff = compareRevisions(parent.items, child.items, { parent: parent.evidence, child: child.evidence });
  const byId = new Map(feedback.map((fb) => [fb.id, fb]));
  const changed = new Map(diff.changed.map((change) => [change.id, change]));
  const added = new Set(diff.added.map((item) => item.id));
  return {
    parentId,
    parentNumber,
    diff,
    outcomesOf: (itemId) =>
      child.feedback_outcomes
        .filter((outcome) => outcome.item_id === itemId || (byId.get(outcome.feedback_id)?.target.type === 'item' && byId.get(outcome.feedback_id)?.target.id === itemId))
        .flatMap((outcome) => {
          const fb = byId.get(outcome.feedback_id);
          return fb ? [{ feedback: fb, status: outcome.status, reason: outcome.reason }] : [];
        }),
    changeOf: (itemId) => changed.get(itemId),
    isAdded: (itemId) => added.has(itemId),
    outcomeCounts: child.feedback_outcomes.reduce<Partial<Record<FeedbackOutcome['status'], number>>>(
      (counts, outcome) => ({ ...counts, [outcome.status]: (counts[outcome.status] ?? 0) + 1 }),
      {},
    ),
    sourceName: (sourceId) =>
      child.sources.find((source) => source.source_id === sourceId)?.path ?? parent.sources.find((source) => source.source_id === sourceId)?.path ?? sourceId,
  };
}
