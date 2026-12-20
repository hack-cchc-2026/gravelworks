// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  convexHull,
  insideRings,
  interiorPoint,
  orientedBox,
  polygonArea,
  rectInsideRings,
  rectsOverlap,
  ringArea,
  ringCentroid,
  ringPerimeter,
  scanline,
  type XY,
} from './geometry';

const rect = (x: number, y: number, w: number, h: number): XY[] => [
  { x, y },
  { x: x + w, y },
  { x: x + w, y: y + h },
  { x, y: y + h },
];

/** An L: a 10 x 10 square without its top right 6 x 6 corner. */
const L: XY[] = [
  { x: 0, y: 0 },
  { x: 4, y: 0 },
  { x: 4, y: 4 },
  { x: 10, y: 4 },
  { x: 10, y: 10 },
  { x: 0, y: 10 },
];

/** A U: opens upwards, the notch is x 3..7, y 0..7. */
const U: XY[] = [
  { x: 0, y: 0 },
  { x: 3, y: 0 },
  { x: 3, y: 7 },
  { x: 7, y: 7 },
  { x: 7, y: 0 },
  { x: 10, y: 0 },
  { x: 10, y: 10 },
  { x: 0, y: 10 },
];

describe('areas and perimeters', () => {
  it('measures a rectangle, whichever way it is wound', () => {
    expect(ringArea(rect(0, 0, 4, 3))).toBe(12);
    expect(ringArea([...rect(0, 0, 4, 3)].reverse())).toBe(12);
    expect(ringPerimeter(rect(0, 0, 4, 3))).toBe(14);
  });

  it('subtracts the backouts from the outline', () => {
    expect(polygonArea([rect(0, 0, 10, 10), rect(2, 2, 2, 3)])).toBe(94);
    expect(polygonArea([])).toBe(0);
  });

  it('finds the centroid of a rectangle and falls back to the mean of a flat ring', () => {
    expect(ringCentroid(rect(0, 0, 4, 2))).toEqual({ x: 2, y: 1 });
    expect(ringCentroid([{ x: 0, y: 0 }, { x: 2, y: 0 }, { x: 4, y: 0 }])).toEqual({ x: 2, y: 0 });
  });
});

describe('convexHull and orientedBox', () => {
  it('drops the points inside', () => {
    const hull = convexHull([...rect(0, 0, 4, 4), { x: 2, y: 2 }, { x: 1, y: 3 }]);
    expect(hull).toHaveLength(4);
  });

  it('gives the sides of an axis-aligned rectangle, short first', () => {
    const box = orientedBox(rect(10, 20, 5, 3));
    expect(box?.short).toBeCloseTo(3);
    expect(box?.long).toBeCloseTo(5);
  });

  it('measures a turned rectangle by its own sides, not by its bounding box', () => {
    const angle = Math.PI / 6;
    const [c, s] = [Math.cos(angle), Math.sin(angle)];
    const turned = [
      [0, 0],
      [6, 0],
      [6, 2],
      [0, 2],
    ].map(([x, y]) => ({ x: x * c - y * s + 50, y: x * s + y * c + 50 }));
    const box = orientedBox(turned);
    expect(box?.short).toBeCloseTo(2, 6);
    expect(box?.long).toBeCloseTo(6, 6);
    expect(box?.angle).toBeCloseTo(angle, 6);
  });

  it('wraps an L in the rectangle that holds it', () => {
    const box = orientedBox(L);
    expect(box?.short).toBeCloseTo(10);
    expect(box?.long).toBeCloseTo(10);
  });

  it('is null for a ring with no area', () => {
    expect(orientedBox([{ x: 0, y: 0 }, { x: 1, y: 1 }, { x: 2, y: 2 }])).toBeNull();
    expect(orientedBox([{ x: 0, y: 0 }, { x: 1, y: 1 }])).toBeNull();
  });
});

describe('inside tests', () => {
  it('treats a backout as outside, even-odd', () => {
    const rings = [rect(0, 0, 10, 10), rect(4, 4, 2, 2)];
    expect(insideRings({ x: 1, y: 1 }, rings)).toBe(true);
    expect(insideRings({ x: 5, y: 5 }, rings)).toBe(false);
    expect(insideRings({ x: 11, y: 5 }, rings)).toBe(false);
  });

  it('lists the stretches of a scan line inside a U', () => {
    expect(scanline(3, [U])).toEqual([
      [0, 3],
      [7, 10],
    ]);
    expect(scanline(8, [U])).toEqual([[0, 10]]);
  });

  it('checks a whole rectangle, not only its centre', () => {
    expect(rectInsideRings({ x: 5, y: 5 }, 4, 4, [rect(0, 0, 10, 10)])).toBe(true);
    expect(rectInsideRings({ x: 5, y: 5 }, 12, 4, [rect(0, 0, 10, 10)])).toBe(false);
    // The centre is inside the ring but the label would cover the hole.
    expect(rectInsideRings({ x: 3, y: 5 }, 4, 2, [rect(0, 0, 10, 10), rect(4, 4, 2, 2)])).toBe(false);
  });

  it('tells overlapping rectangles apart, with a margin', () => {
    const a = { x: 0, y: 0, width: 10, height: 10 };
    expect(rectsOverlap(a, { x: 9, y: 0, width: 10, height: 10 })).toBe(true);
    expect(rectsOverlap(a, { x: 10, y: 0, width: 10, height: 10 })).toBe(false);
    expect(rectsOverlap(a, { x: 11, y: 0, width: 10, height: 10 }, 2)).toBe(true);
  });
});

describe('interiorPoint', () => {
  it('is the centre of a rectangle', () => {
    expect(interiorPoint([rect(0, 0, 8, 4)])).toEqual({ x: 4, y: 2 });
  });

  it('stays inside an L whose centroid is inside', () => {
    const point = interiorPoint([L]);
    expect(point && insideRings(point, [L])).toBe(true);
  });

  it('leaves the notch of a U: its centroid is outside the shape', () => {
    const centroid = ringCentroid(U);
    expect(insideRings(centroid, [U])).toBe(false);
    const point = interiorPoint([U]);
    expect(point).not.toBeNull();
    expect(insideRings(point as XY, [U])).toBe(true);
  });

  it('leaves the hole of a ring whose centroid is in the hole', () => {
    const rings = [rect(0, 0, 10, 10), rect(3, 3, 4, 4)];
    const point = interiorPoint(rings);
    expect(point).not.toBeNull();
    expect(insideRings(point as XY, rings)).toBe(true);
  });

  it('is null without area', () => {
    expect(interiorPoint([[{ x: 0, y: 0 }, { x: 1, y: 1 }, { x: 2, y: 2 }]])).toBeNull();
    expect(interiorPoint([])).toBeNull();
  });
});
