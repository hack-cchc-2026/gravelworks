// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { CubicacionItem } from '../api/cubicacion';
import { applyFeedback, LOS_AROMOS } from '../api/cubicacionMock';
import { compareRevisions, isEmptyDiff } from './compare';
import { formatItemQuantity, parseQuantity, PENDING_QUANTITY } from './format';
import { pollDelay, POLL_MAX_MS, POLL_MIN_MS } from './queries';

const item = (id: string, quantity: number | null, extra: Partial<CubicacionItem> = {}): CubicacionItem => ({
  id,
  description: `Partida ${id}`,
  unit: 'ml',
  quantity,
  status: 'estimated',
  evidence_ids: [],
  ...extra,
});

describe('compareRevisions', () => {
  it('matches by id, not by position: added, removed and changed', () => {
    const parent = [item('1', 10), item('2', 20), item('3', 30)];
    const child = [item('3', 30), item('1', 12, { status: 'measured' }), item('4', 5)];
    const diff = compareRevisions(parent, child);
    expect(diff.added.map((entry) => entry.id)).toEqual(['4']);
    expect(diff.removed.map((entry) => entry.id)).toEqual(['2']);
    expect(diff.changed).toEqual([expect.objectContaining({ id: '1', fields: ['quantity', 'status'] })]);
  });

  it('finds no change between equal revisions', () => {
    expect(isEmptyDiff(compareRevisions(LOS_AROMOS.items, structuredClone(LOS_AROMOS.items)))).toBe(true);
  });

  it('on Los Aromos, a rejected partida is removed and a scope correction changes only the scope', () => {
    const child = applyFeedback(LOS_AROMOS, [
      { id: 'f1', revision_id: 'r', actor_id: 'a', created_at: '', target: { type: 'item', id: '1.1' }, action: 'reject', rationale: 'Va por otro contrato' },
      { id: 'f2', revision_id: 'r', actor_id: 'a', created_at: '', target: { type: 'item', id: '1.3' }, action: 'edit_scope', corrected_scope: 'Solo el frente', rationale: '' },
    ]);
    const diff = compareRevisions(LOS_AROMOS.items, child.items);
    expect(diff.removed.map((entry) => entry.id)).toEqual(['1.1']);
    expect(diff.changed).toEqual([expect.objectContaining({ id: '1.3', fields: ['scope'] })]);
    expect(child.feedback_outcomes.map((outcome) => outcome.status)).toEqual(['applied', 'applied']);
    expect(child.summary.counts.measured).toBe(LOS_AROMOS.summary.counts.measured - 1);
  });
});

describe('format', () => {
  it('shows a quantity the agent could not give as «pendiente», never 0', () => {
    expect(formatItemQuantity({ quantity: null, unit: 'm2' })).toBe(PENDING_QUANTITY);
    expect(formatItemQuantity({ quantity: 0, unit: 'm2' })).toBe('0 m²');
    expect(formatItemQuantity({ quantity: 1680.5, unit: 'm3' })).toBe('1.680,5 m³');
  });

  it('reads a quantity typed with a comma or a dot', () => {
    expect(parseQuantity('166')).toBe(166);
    expect(parseQuantity('166,5')).toBe(166.5);
    expect(parseQuantity('1.680,5')).toBe(1680.5);
    expect(parseQuantity('166.5')).toBe(166.5);
    expect(parseQuantity('')).toBeNull();
    expect(parseQuantity('-3')).toBeNull();
    expect(parseQuantity('abc')).toBeNull();
  });
});

describe('pollDelay', () => {
  it('waits longer the longer a revision runs, between one and ten seconds', () => {
    const start = '2026-12-19T12:00:00Z';
    const at = (seconds: number) => Date.parse(start) + seconds * 1000;
    expect(pollDelay(start, at(0))).toBe(POLL_MIN_MS);
    expect(pollDelay(start, at(20))).toBe(5000);
    expect(pollDelay(start, at(600))).toBe(POLL_MAX_MS);
  });
});
