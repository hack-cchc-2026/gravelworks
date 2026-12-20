// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { Point, Shape } from '../api/types';
import { changedShapes } from './changes';

const p = (x: number, y: number): Point => ({ x, y });
const shape = (id: string, extra: Partial<Shape> = {}): Shape => ({
  id,
  page_id: 'page',
  condition_id: 'wall',
  type: 'line',
  points: [p(0.1, 0.1), p(0.5, 0.1)],
  meta: {},
  z_index: 0,
  ...extra,
});
const square = (from: number, to: number): Point[] => [p(from, from), p(to, from), p(to, to), p(from, to)];

describe('changedShapes', () => {
  it('pairs the same geometry drawn with other ids, in any direction', () => {
    const changes = changedShapes([shape('a')], [shape('b', { points: [p(0.5, 0.1), p(0.1, 0.1)] })]);
    expect(changes.before.size).toBe(0);
    expect(changes.after.size).toBe(0);
    expect(changes.conditionIds.size).toBe(0);
  });

  it('marks what moved, appeared or disappeared, on its own side', () => {
    const changes = changedShapes(
      [shape('same'), shape('moved', { points: [p(0.1, 0.2), p(0.5, 0.2)] })],
      [shape('same2'), shape('moved2', { points: [p(0.1, 0.3), p(0.5, 0.3)] }), shape('new', { condition_id: 'column', type: 'countItem', points: [p(0.4, 0.4)] })],
    );
    expect([...changes.before]).toEqual([['moved', 'whole']]);
    expect([...changes.after]).toEqual([
      ['moved2', 'whole'],
      ['new', 'whole'],
    ]);
    expect([...changes.conditionIds].sort()).toEqual(['column', 'wall']);
  });

  it('does not pair across partidas, and pairs each shape once', () => {
    const changes = changedShapes([shape('a')], [shape('b'), shape('c'), shape('d', { condition_id: 'other' })]);
    expect(changes.before.size).toBe(0);
    expect([...changes.after.keys()]).toEqual(['c', 'd']);
  });

  it('keeps the outline and marks only the holes that differ', () => {
    const slab = (id: string, holes: Point[][]) => shape(id, { type: 'polygon', points: square(0, 1), meta: { backouts: holes } });
    const changes = changedShapes([slab('a', [square(0.1, 0.2), square(0.3, 0.4)])], [slab('b', [square(0.1, 0.2), square(0.3, 0.45)])]);
    expect(changes.before.get('a')).toEqual([1]);
    expect(changes.after.get('b')).toEqual([1]);
    expect([...changes.conditionIds]).toEqual(['wall']);
  });
});
