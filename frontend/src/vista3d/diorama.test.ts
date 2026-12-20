// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { levelsFor, MAQUETA_PALETTE, MIN_SIDE_M, mulberry32, roadDashes, sceneryBounds, shadowReach, sunPosition, terrainFor, TREE_SEED, treeBaseScale, treePositions, type Rect } from './diorama';
import type { Bounds } from './geometry';

const BUILDING: Bounds = { minX: 2, maxX: 32, minY: 1, maxY: 17, height: 2.6 };
const edges = (rect: Rect) => ({ left: rect.x - rect.width / 2, right: rect.x + rect.width / 2, near: rect.z - rect.depth / 2, far: rect.z + rect.depth / 2 });
const contains = (outer: Rect, inner: Rect) => {
  const a = edges(outer);
  const b = edges(inner);
  return b.left >= a.left - 1e-9 && b.right <= a.right + 1e-9 && b.near >= a.near - 1e-9 && b.far <= a.far + 1e-9;
};
const overlaps = (a: Rect, b: Rect) => {
  const p = edges(a);
  const q = edges(b);
  return p.left < q.right && q.left < p.right && p.near < q.far && q.near < p.far;
};

describe('terrainFor', () => {
  const terrain = terrainFor(BUILDING);

  it('centers the lawn on the model and leaves room on every side', () => {
    expect(terrain.footprint).toEqual({ x: 17, z: 9, width: 30, depth: 16 });
    expect(terrain.plot.x).toBe(17);
    expect(terrain.plot.z).toBe(9);
    expect(terrain.plot.width).toBeGreaterThan(30);
    expect(terrain.plot.depth).toBeGreaterThan(16);
    expect(contains(terrain.plot, terrain.footprint)).toBe(true);
  });

  it('sizes the lawn by the longest side of the model', () => {
    const small = terrainFor({ minX: 0, maxX: 10, minY: 0, maxY: 10, height: 3 });
    const large = terrainFor({ minX: 0, maxX: 100, minY: 0, maxY: 100, height: 3 });
    const padOf = (t: ReturnType<typeof terrainFor>) => (t.plot.width - t.footprint.width) / 2;
    expect(padOf(large)).toBeGreaterThan(padOf(small));
    expect(large.base.width).toBeGreaterThan(small.base.width);
    // The same model twice as large gives a terrain twice as large, within the limits of the sizes.
    const twice = terrainFor({ minX: 0, maxX: 60, minY: 0, maxY: 60, height: 3 });
    const once = terrainFor({ minX: 0, maxX: 30, minY: 0, maxY: 30, height: 3 });
    expect(twice.base.width / once.base.width).toBeGreaterThan(1.5);
    expect(twice.base.width / once.base.width).toBeLessThan(2.5);
  });

  it('puts the street in front of the lawn, the sidewalk between them, and the wooden base under everything', () => {
    const plotFront = terrain.plot.z + terrain.plot.depth / 2;
    expect(edges(terrain.road).near).toBeGreaterThanOrEqual(plotFront);
    expect(contains(terrain.base, terrain.plot)).toBe(true);
    expect(contains(terrain.base, terrain.road)).toBe(true);
    for (const walk of terrain.sidewalks) expect(contains(terrain.base, walk)).toBe(true);
    expect(terrain.baseThickness).toBeGreaterThan(0);
  });

  it('keeps the paths off the building', () => {
    for (const walk of terrain.sidewalks) expect(overlaps(walk, terrain.footprint)).toBe(false);
  });

  it('sizes a point or a flat sheet as a minimum model', () => {
    const point = terrainFor({ minX: 5, maxX: 5, minY: 5, maxY: 5, height: 0 });
    expect(point.footprint.width).toBe(MIN_SIDE_M);
    expect(point.footprint.depth).toBe(MIN_SIDE_M);
    expect(point.plot.width).toBeGreaterThan(MIN_SIDE_M);
    expect(Number.isFinite(point.base.width)).toBe(true);
  });

  it('keeps the layers below the foot of the model, in order', () => {
    const levels = levelsFor(terrain);
    expect(levels.baseBottom).toBeLessThan(levels.baseTop);
    expect(levels.baseTop).toBeLessThan(levels.grass);
    expect(levels.grass).toBeLessThan(levels.sidewalk);
    expect(levels.sidewalk).toBeLessThan(0);
    expect(levels.road).toBeLessThan(levels.sidewalk);
    expect(levels.roadMark).toBeGreaterThan(levels.road);
    expect(levels.roadMark).toBeLessThan(0);
  });

  it('draws center-line dashes inside the street', () => {
    const dashes = roadDashes(terrain);
    expect(dashes.length).toBeGreaterThan(3);
    for (const dash of dashes) expect(contains(terrain.road, dash)).toBe(true);
  });

  it('puts the sun over the terrain and a shadow map that covers it', () => {
    const [x, y, z] = sunPosition(terrain);
    expect(y).toBeGreaterThan(0);
    expect(Math.hypot(x - terrain.base.x, z - terrain.base.z)).toBeGreaterThan(0);
    expect(shadowReach(terrain)).toBeGreaterThanOrEqual(Math.hypot(terrain.base.width, terrain.base.depth) / 2 - 1e-9);
  });

  it('frames the model with a share of the lawn, never more than the lawn', () => {
    const framed = sceneryBounds(BUILDING, terrain);
    expect(framed.minX).toBeLessThan(BUILDING.minX);
    expect(framed.maxX).toBeGreaterThan(BUILDING.maxX);
    expect(framed.minX).toBeGreaterThanOrEqual(edges(terrain.plot).left);
    expect(framed.height).toBe(BUILDING.height);
  });
});

describe('mulberry32', () => {
  it('gives the same sequence for the same seed and numbers in [0, 1)', () => {
    const a = mulberry32(7);
    const b = mulberry32(7);
    const first = Array.from({ length: 20 }, () => a());
    expect(first).toEqual(Array.from({ length: 20 }, () => b()));
    for (const value of first) {
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
    }
  });

  it('gives another sequence for another seed', () => {
    expect(mulberry32(1)()).not.toBe(mulberry32(2)());
  });
});

describe('treePositions', () => {
  const terrain = terrainFor(BUILDING);

  it('is deterministic: the same seed gives the same trees', () => {
    expect(treePositions(terrain, 42)).toEqual(treePositions(terrain, 42));
    expect(treePositions(terrain)).toEqual(treePositions(terrain, TREE_SEED));
  });

  it('changes with the seed', () => {
    expect(treePositions(terrain, 1)).not.toEqual(treePositions(terrain, 2));
  });

  it('plants a good number of trees, up to the limit', () => {
    const trees = treePositions(terrain);
    expect(trees.length).toBeGreaterThan(8);
    expect(treePositions(terrain, TREE_SEED, 5)).toHaveLength(5);
    expect(treePositions(terrain, TREE_SEED, 0)).toEqual([]);
  });

  it('keeps every tree on the lawn, off the building and its paths', () => {
    for (const tree of treePositions(terrain)) {
      const point: Rect = { x: tree.x, z: tree.z, width: 0, depth: 0 };
      expect(contains(terrain.plot, point)).toBe(true);
      expect(overlaps(terrain.keepOut, point)).toBe(false);
      expect(overlaps(terrain.footprint, point)).toBe(false);
      for (const walk of terrain.sidewalks.slice(0, 4)) expect(overlaps(walk, point)).toBe(false);
    }
  });

  it('keeps the trees apart from one another', () => {
    const trees = treePositions(terrain);
    const base = treeBaseScale(terrain);
    for (let i = 0; i < trees.length; i++) {
      for (let j = i + 1; j < trees.length; j++) {
        expect(Math.hypot(trees[i].x - trees[j].x, trees[i].z - trees[j].z)).toBeGreaterThan(base * 0.5);
      }
    }
  });

  it('gives each tree a size and a tone of the palette', () => {
    for (const tree of treePositions(terrain)) {
      expect(tree.scale).toBeGreaterThan(0.5);
      expect(tree.scale).toBeLessThan(1.5);
      expect(Number.isInteger(tree.tone)).toBe(true);
      expect(tree.tone).toBeGreaterThanOrEqual(0);
      expect(tree.tone).toBeLessThan(MAQUETA_PALETTE.crowns.length);
    }
  });

  it('grows the trees with the model, within limits', () => {
    expect(treeBaseScale(terrainFor({ minX: 0, maxX: 5, minY: 0, maxY: 5, height: 3 }))).toBe(0.4);
    expect(treeBaseScale(terrainFor({ minX: 0, maxX: 1000, minY: 0, maxY: 1000, height: 3 }))).toBe(2.5);
  });
});
