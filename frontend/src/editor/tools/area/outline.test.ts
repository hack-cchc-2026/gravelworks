// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { Point } from '../../../api/types';
import type { FitRect } from '../../fit';
import {
  closesOutline,
  holePointProblem,
  holeProblem,
  insideArea,
  isSimpleRing,
  newEdgeCrosses,
  screenDistance,
  segmentsMeet,
} from './outline';

const p = (x: number, y: number): Point => ({ x, y });
const fit: FitRect = { offset: { x: 0, y: 0 }, width: 1000, height: 500 };
const square = [p(0.1, 0.1), p(0.5, 0.1), p(0.5, 0.5), p(0.1, 0.5)];
/** An L: the corner x > 0.3 and y > 0.3 is outside. */
const ell = [p(0.1, 0.1), p(0.5, 0.1), p(0.5, 0.3), p(0.3, 0.3), p(0.3, 0.5), p(0.1, 0.5)];

describe('segmentsMeet', () => {
  it('finds crossings, touching ends and collinear overlap', () => {
    expect(segmentsMeet(p(0, 0), p(1, 1), p(0, 1), p(1, 0))).toBe(true);
    expect(segmentsMeet(p(0, 0), p(1, 0), p(1, 0), p(2, 1))).toBe(true);
    expect(segmentsMeet(p(0, 0), p(2, 0), p(1, 0), p(3, 0))).toBe(true);
    expect(segmentsMeet(p(0, 0), p(1, 0), p(0, 1), p(1, 1))).toBe(false);
    expect(segmentsMeet(p(0, 0), p(1, 0), p(2, 0), p(3, 0))).toBe(false);
  });
});

describe('newEdgeCrosses', () => {
  it('lets a new edge touch only the edge before it', () => {
    const open = [p(0.1, 0.1), p(0.5, 0.1), p(0.5, 0.5)];
    expect(newEdgeCrosses(open, p(0.1, 0.5))).toBe(false);
    // Back over the first edge: a bow tie.
    expect(newEdgeCrosses(open, p(0.3, 0))).toBe(true);
  });

  it('rejects going back along the last edge', () => {
    expect(newEdgeCrosses([p(0.1, 0.1), p(0.5, 0.1)], p(0.3, 0.1))).toBe(true);
    expect(newEdgeCrosses([p(0.1, 0.1), p(0.5, 0.1)], p(0.7, 0.1))).toBe(false);
  });
});

describe('isSimpleRing', () => {
  it('accepts a square and an L, rejects a bow tie, a flat ring and fewer than 3 points', () => {
    expect(isSimpleRing(square)).toBe(true);
    expect(isSimpleRing(ell)).toBe(true);
    expect(isSimpleRing([p(0.1, 0.1), p(0.5, 0.5), p(0.5, 0.1), p(0.1, 0.5)])).toBe(false);
    expect(isSimpleRing([p(0.1, 0.1), p(0.3, 0.1), p(0.5, 0.1)])).toBe(false);
    expect(isSimpleRing([p(0.1, 0.1), p(0.3, 0.1)])).toBe(false);
  });
});

describe('closesOutline', () => {
  const open = [p(0.1, 0.1), p(0.5, 0.1), p(0.5, 0.5)];

  it('closes with 3 points or more and a click less than 5 screen px from the first', () => {
    expect(closesOutline(open, p(0.1 + 4 / 1000, 0.1), fit, 1)).toBe(true);
    expect(closesOutline(open, p(0.1 + 6 / 1000, 0.1), fit, 1)).toBe(false);
    expect(closesOutline(open.slice(0, 2), p(0.1, 0.1), fit, 1)).toBe(false);
  });

  it('measures on screen: the zoom shrinks the distance in plan units', () => {
    expect(screenDistance(p(0, 0), p(0.001, 0), fit, 4)).toBeCloseTo(4);
    expect(closesOutline(open, p(0.1 + 2 / 1000, 0.1), fit, 4)).toBe(false);
  });
});

describe('a hole in an area', () => {
  it('is inside the outline and outside the other holes; the edge is not inside', () => {
    const holed = [square, [p(0.2, 0.2), p(0.3, 0.2), p(0.3, 0.3), p(0.2, 0.3)]];
    expect(insideArea(p(0.4, 0.4), holed)).toBe(true);
    expect(insideArea(p(0.25, 0.25), holed)).toBe(false);
    expect(insideArea(p(0.5, 0.3), holed)).toBe(false);
    expect(insideArea(p(0.7, 0.3), holed)).toBe(false);
  });

  it('fits only when every edge stays inside, even across the notch of an L', () => {
    expect(holeProblem([p(0.15, 0.15), p(0.25, 0.15), p(0.2, 0.25)], [ell])).toBeNull();
    // Every vertex is inside the L, but the edge from (0.45, 0.2) to (0.2, 0.45) cuts the notch.
    expect(holeProblem([p(0.45, 0.2), p(0.2, 0.45), p(0.15, 0.15)], [ell])).toBe('outside');
  });

  it('tells a hole that meets another hole from one that leaves the area', () => {
    const holed = [square, [p(0.2, 0.2), p(0.3, 0.2), p(0.3, 0.3), p(0.2, 0.3)]];
    // Around the other hole, inside it, across it.
    expect(holeProblem([p(0.15, 0.15), p(0.45, 0.15), p(0.45, 0.45), p(0.15, 0.45)], holed)).toBe('overlap');
    expect(holeProblem([p(0.22, 0.22), p(0.28, 0.22), p(0.25, 0.28)], holed)).toBe('overlap');
    expect(holeProblem([p(0.25, 0.25), p(0.4, 0.25), p(0.4, 0.4)], holed)).toBe('overlap');
    expect(holeProblem([p(0.15, 0.25), p(0.4, 0.25), p(0.4, 0.4)], holed)).toBe('overlap');
    expect(holeProblem([p(0.35, 0.35), p(0.45, 0.35), p(0.45, 0.45)], holed)).toBeNull();
    expect(holeProblem([p(0.35, 0.35), p(0.6, 0.35), p(0.45, 0.45)], holed)).toBe('outside');
    expect(holePointProblem(p(0.25, 0.25), holed)).toBe('overlap');
    expect(holePointProblem(p(0.7, 0.25), holed)).toBe('outside');
  });
});
