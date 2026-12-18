import { describe, expect, it } from 'vitest';
import type { Shape } from '../../api/types';
import type { FitRect } from '../fit';
import { distanceToSegment, hitTest, sameScreenSpot } from './hitTest';
import type { DrawableShape } from './geometry';

// 1000 × 500 fitted pixels: 0.001 in x is 1 px, 0.002 in y is 1 px at zoom 1.
const fit: FitRect = { offset: { x: 0, y: 0 }, width: 1000, height: 500 };

const item = (shape: Partial<Shape> & Pick<Shape, 'id' | 'type' | 'points'>): DrawableShape => ({
  shape: { page_id: 'p', condition_id: 'c', meta: {}, z_index: 0, ...shape },
  color: '#000000',
});

const wall = item({
  id: 'wall',
  type: 'line',
  points: [
    { x: 0.1, y: 0.5 },
    { x: 0.9, y: 0.5 },
  ],
});
const slab = item({
  id: 'slab',
  type: 'polygon',
  points: [
    { x: 0.2, y: 0.2 },
    { x: 0.8, y: 0.2 },
    { x: 0.8, y: 0.8 },
    { x: 0.2, y: 0.8 },
  ],
  meta: {
    backouts: [
      [
        { x: 0.3, y: 0.3 },
        { x: 0.4, y: 0.3 },
        { x: 0.4, y: 0.4 },
        { x: 0.3, y: 0.4 },
      ],
    ],
  },
});
const lamp = item({ id: 'lamp', type: 'countItem', points: [{ x: 0.6, y: 0.6 }] });

describe('distanceToSegment', () => {
  it('measures to the closest point of the segment, ends included', () => {
    expect(distanceToSegment({ x: 5, y: 3 }, { x: 0, y: 0 }, { x: 10, y: 0 })).toBe(3);
    expect(distanceToSegment({ x: 13, y: 4 }, { x: 0, y: 0 }, { x: 10, y: 0 })).toBe(5);
    expect(distanceToSegment({ x: 3, y: 4 }, { x: 0, y: 0 }, { x: 0, y: 0 })).toBe(5);
  });
});

describe('hitTest', () => {
  it('hits a line within a few screen pixels and misses farther away', () => {
    expect(hitTest({ x: 0.5, y: 0.5 + 0.002 * 5 }, [wall], fit, 1)).toBe('wall');
    expect(hitTest({ x: 0.5, y: 0.5 + 0.002 * 20 }, [wall], fit, 1)).toBeNull();
  });

  it('measures in screen pixels, so zooming in makes the tolerance smaller on the plan', () => {
    const point = { x: 0.5, y: 0.5 + 0.002 * 5 };
    expect(hitTest(point, [wall], fit, 4)).toBeNull();
  });

  it('hits the inside of an area but not its backout', () => {
    expect(hitTest({ x: 0.6, y: 0.3 }, [slab], fit, 1)).toBe('slab');
    expect(hitTest({ x: 0.35, y: 0.35 }, [slab], fit, 1)).toBeNull();
    expect(hitTest({ x: 0.05, y: 0.05 }, [slab], fit, 1)).toBeNull();
  });

  it('gives the topmost shape: the last one in drawing order', () => {
    expect(hitTest({ x: 0.5, y: 0.5 }, [slab, wall], fit, 1)).toBe('wall');
    expect(hitTest({ x: 0.6, y: 0.6 }, [slab, wall, lamp], fit, 1)).toBe('lamp');
  });

  it('hits a bezier near its curve, not near the chord', () => {
    const curve = item({
      id: 'curve',
      type: 'lineBezier',
      points: [
        { x: 0.1, y: 0.2 },
        { x: 0.9, y: 0.2 },
      ],
      meta: {
        control_points: [
          { x: 0, y: 0.6 },
          { x: 0.8, y: 0.6 },
        ],
      },
    });
    // The curve bends down to y = 0.2 + 0.45 at the middle.
    expect(hitTest({ x: 0.5, y: 0.65 }, [curve], fit, 1)).toBe('curve');
    expect(hitTest({ x: 0.5, y: 0.2 }, [curve], fit, 1)).toBeNull();
  });

  it('never hits with a point that is not a number', () => {
    expect(hitTest({ x: Number.NaN, y: 0.5 }, [wall], fit, 1)).toBeNull();
  });
});

describe('sameScreenSpot', () => {
  it('compares in screen pixels', () => {
    expect(sameScreenSpot({ x: 0.5, y: 0.5 }, { x: 0.502, y: 0.5 }, fit, 1)).toBe(true);
    expect(sameScreenSpot({ x: 0.5, y: 0.5 }, { x: 0.502, y: 0.5 }, fit, 4)).toBe(false);
  });
});
