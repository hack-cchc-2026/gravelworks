import type { ReviewFeedback, Revision } from '../api/cubicacion';

/** Whether a correction already went into a refinement: a later revision lists its id in its input. */
export type FeedbackState = { sent: false } | { sent: true; revisionId: string; revisionNumber: number };

type RevisionRef = Pick<Revision, 'id' | 'revision_number' | 'input'>;

/** Where each correction of a revision stands. Pending corrections are the ones no revision has sent yet. */
export function feedbackStates(revisions: readonly RevisionRef[], feedback: readonly ReviewFeedback[]): Map<string, FeedbackState> {
  const sentIn = new Map<string, { revisionId: string; revisionNumber: number }>();
  for (const revision of revisions) {
    for (const id of revision.input?.feedback_ids ?? []) {
      if (!sentIn.has(id)) sentIn.set(id, { revisionId: revision.id, revisionNumber: revision.revision_number });
    }
  }
  return new Map(
    feedback.map((fb): [string, FeedbackState] => {
      const sent = sentIn.get(fb.id);
      return [fb.id, sent ? { sent: true, ...sent } : { sent: false }];
    }),
  );
}

/** The partida a correction belongs to; corrections about the whole revision are grouped apart. */
export function correctionGroup(fb: ReviewFeedback): string {
  return fb.target.type === 'item' ? fb.target.id : 'general';
}
