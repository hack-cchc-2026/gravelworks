// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { Measurement, Shape, TakeoffResponse } from '../../api/types';
import { applyOptimistic, mergeBatchResponse } from './takeoffCache';

const shape = (id: string, condition: string): Shape => ({
  id,
  page_id: 'p',
  condition_id: condition,
  type: 'countItem',
  points: [{ x: 0.5, y: 0.5 }],
  meta: {},
  z_index: 0,
});
const m = (condition: string, qkey: string, value: number | null): Measurement => ({
  condition_id: condition,
  qkey,
  value,
  reason: null,
  warnings: [],
});

const takeoff: TakeoffResponse = {
  page: {} as TakeoffResponse['page'],
  shapes: [shape('a', 'lamps'), shape('w', 'wall')],
  measurements: [m('lamps', 'count.EA', 1), m('wall', 'lineLength.LM', 10)],
};

describe('applyOptimistic', () => {
  it('draws the change at once and leaves the quantities alone', () => {
    const next = applyOptimistic(takeoff, { before: [], after: [shape('b', 'lamps')] });
    expect(next.shapes.map((s) => s.id)).toEqual(['a', 'w', 'b']);
    expect(next.measurements).toBe(takeoff.measurements);
  });
});

describe('mergeBatchResponse', () => {
  it('takes the written shapes and replaces the quantities of the touched partidas only', () => {
    const change = { before: [], after: [shape('b', 'lamps')] };
    const next = mergeBatchResponse(applyOptimistic(takeoff, change), change, {
      shapes: [{ ...shape('b', 'lamps'), z_index: 3 }],
      measurements: [m('lamps', 'count.EA', 2)],
    });
    expect(next.shapes.map((s) => [s.id, s.z_index])).toEqual([
      ['a', 0],
      ['w', 0],
      ['b', 3],
    ]);
    expect(next.measurements).toEqual([m('wall', 'lineLength.LM', 10), m('lamps', 'count.EA', 2)]);
  });

  it('drops stale quantities of a touched partida the response leaves out', () => {
    const change = { before: [shape('a', 'lamps')], after: [] };
    const next = mergeBatchResponse(applyOptimistic(takeoff, change), change, { shapes: [], measurements: [] });
    expect(next.shapes.map((s) => s.id)).toEqual(['w']);
    expect(next.measurements).toEqual([m('wall', 'lineLength.LM', 10)]);
  });
});
