import { describe, expect, it } from 'vitest';
import type { ReviewFeedback } from '../api/cubicacion';
import { correctionGroup, feedbackStates } from './feedbackState';

const fb = (id: string, target: ReviewFeedback['target']) => ({ id, target }) as ReviewFeedback;

describe('feedbackStates', () => {
  it('marks a correction as sent when a later revision lists it, and pending otherwise', () => {
    const feedback = [fb('f1', { type: 'item', id: '1.2' }), fb('f2', { type: 'item', id: '2.1' })];
    const revisions = [
      { id: 'r1', revision_number: 1, input: null },
      { id: 'r4', revision_number: 4, input: { feedback_ids: ['f1'] } },
    ] as never;
    const states = feedbackStates(revisions, feedback);
    expect(states.get('f1')).toEqual({ sent: true, revisionId: 'r4', revisionNumber: 4 });
    expect(states.get('f2')).toEqual({ sent: false });
  });

  it('groups corrections by partida, and corrections about the whole revision apart', () => {
    expect(correctionGroup(fb('f1', { type: 'item', id: '3.4' }))).toBe('3.4');
    expect(correctionGroup(fb('f2', { type: 'revision', id: 'r1' }))).toBe('general');
  });
});
