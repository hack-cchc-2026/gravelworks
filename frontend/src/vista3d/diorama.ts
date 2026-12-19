/**
 * Pure layout of the "Modo maqueta": the terrain around the model, its sidewalks and street, and where the trees
 * stand. No three, no React: the scene only draws these numbers. It adds scenery around what was measured and never
 * changes a quantity or a solid.
 *
 * World axes follow the scene: plan x is X, plan y (down the sheet) is Z and up is Y. Sizes are in meters.
 */
import type { Vec3 } from './framing';
import type { Bounds } from './geometry';

/** A rectangle on the ground, by its center. */
export type Rect = { x: number; z: number; width: number; depth: number };

export type Terrain = {
  /** Longest side of the footprint of the model (at least `MIN_SIDE_M`). */
  side: number;
  footprint: Rect;
  /** The lawn around the model. */
  plot: Rect;
  /** The wooden base under everything, a rim wider than the lawn and the street. */
  base: Rect;
  baseThickness: number;
  /** Paths: the one around the building, the one to the street and the one along the street. */
  sidewalks: Rect[];
  road: Rect;
  /** Where no tree may stand. */
  keepOut: Rect;
};

/** A footprint shorter than this (one count item, a flat sheet) is sized as this long. */
export const MIN_SIDE_M = 4;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

function grow(rect: Rect, by: number): Rect {
  return { x: rect.x, z: rect.z, width: rect.width + 2 * by, depth: rect.depth + 2 * by };
}

/** Palette of the maqueta: whites for the building, light wood for the base, greens for the vegetation. */
export const MAQUETA_PALETTE = {
  background: '#e9edef',
  building: '#f8f6f1',
  slab: '#ece8df',
  edge: '#8c877c',
  wood: '#dcbd90',
  grass: '#9ccb86',
  sidewalk: '#ebe8e0',
  road: '#b6b9bc',
  roadMark: '#f6f4ee',
  trunk: '#b08a5c',
  crowns: ['#6bad68', '#84ba70', '#58985c'],
} as const;

/** Size and place of the terrain, its sidewalks and its street, from the box around the model. */
export function terrainFor(bounds: Bounds): Terrain {
  const width = Math.max(bounds.maxX - bounds.minX, MIN_SIDE_M);
  const depth = Math.max(bounds.maxY - bounds.minY, MIN_SIDE_M);
  const side = Math.max(width, depth);
  const footprint: Rect = { x: (bounds.minX + bounds.maxX) / 2, z: (bounds.minY + bounds.maxY) / 2, width, depth };

  const pad = clamp(0.35 * side, 4, 40);
  const gap = clamp(0.06 * side, 1, 3);
  const walk = clamp(0.04 * side, 1, 2.5);
  const roadDepth = clamp(0.2 * side, 5, 14);
  const rim = clamp(0.04 * side, 0.3, 1.5);

  const plot = grow(footprint, pad);
  const plotFront = plot.z + plot.depth / 2;
  const around = grow(footprint, gap + walk);
  const inner = grow(footprint, gap);
  const frontOfAround = around.z + around.depth / 2;

  const streetWalk: Rect = { x: plot.x, z: plotFront + walk / 2, width: plot.width, depth: walk };
  const road: Rect = { x: plot.x, z: plotFront + walk + roadDepth / 2, width: plot.width, depth: roadDepth };
  const connector: Rect = { x: footprint.x, z: (frontOfAround + plotFront) / 2, width: walk * 1.5, depth: plotFront - frontOfAround };

  // Four bands make the path around the building (a hollow ring).
  const sidewalks: Rect[] = [
    { x: around.x, z: around.z - (around.depth - walk) / 2, width: around.width, depth: walk },
    { x: around.x, z: around.z + (around.depth - walk) / 2, width: around.width, depth: walk },
    { x: around.x - (around.width - walk) / 2, z: around.z, width: walk, depth: inner.depth },
    { x: around.x + (around.width - walk) / 2, z: around.z, width: walk, depth: inner.depth },
    connector,
    streetWalk,
  ];

  const frontEdge = road.z + road.depth / 2;
  const backEdge = plot.z - plot.depth / 2;
  const baseCore: Rect = { x: plot.x, z: (frontEdge + backEdge) / 2, width: plot.width, depth: frontEdge - backEdge };

  return {
    side,
    footprint,
    plot,
    base: grow(baseCore, rim),
    baseThickness: clamp(0.03 * side, 0.2, 1.2),
    sidewalks,
    road,
    keepOut: grow(footprint, gap + walk + 0.04 * side),
  };
}

/** Heights of the layers of the terrain, in meters, with the foot of the model at 0. Everything sits a little below it, by a step that grows with the model, so no layer fights with a flat solid in the depth buffer. */
export type Levels = { baseBottom: number; baseTop: number; grass: number; sidewalk: number; road: number; roadMark: number };

export function levelsFor(terrain: Terrain): Levels {
  const step = clamp(0.003 * terrain.side, 0.03, 0.12);
  const road = -step * 0.5;
  return {
    baseBottom: -2 * step - terrain.baseThickness,
    baseTop: -2 * step,
    grass: -step,
    sidewalk: -step * 0.15,
    road,
    roadMark: road + Math.max(0.01, step * 0.15),
  };
}

/** Dashes of the center line of the street, as boxes along X. */
export function roadDashes(terrain: Terrain): Rect[] {
  const { road, side } = terrain;
  const length = clamp(0.06 * side, 0.8, 3);
  const period = length * 2.2;
  const count = Math.max(0, Math.floor((road.width - length) / period) + 1);
  const used = (count - 1) * period + length;
  const start = road.x - used / 2 + length / 2;
  return Array.from({ length: count }, (_, index) => ({ x: start + index * period, z: road.z, width: length, depth: clamp(0.012 * side, 0.12, 0.35) }));
}

/** Seeded generator of numbers in [0, 1): the same seed always gives the same sequence. */
export function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export type Tree = {
  x: number;
  z: number;
  /** Size of this tree, as a multiple of the base size of the model. */
  scale: number;
  /** Index into `MAQUETA_PALETTE.crowns`. */
  tone: number;
};

/** The fixed seed of the scenery, so the same project shows the same trees every time. */
export const TREE_SEED = 20261218;
const MAX_TREES = 120;

/** Base size of a tree: it grows with the model, within sensible limits. */
export function treeBaseScale(terrain: Terrain): number {
  return clamp(terrain.side / 30, 0.4, 2.5);
}

/** Dimensions of a tree of scale 1, in meters: a trunk and a round crown on top. */
export const TREE = { trunkHeight: 1.6, trunkRadius: 0.2, crownRadius: 1.9 } as const;

const inside = (rect: Rect, x: number, z: number, by = 0) => Math.abs(x - rect.x) <= rect.width / 2 + by && Math.abs(z - rect.z) <= rect.depth / 2 + by;

/**
 * Where the trees stand: a row along the street and scattered ones on the lawn, never on the building or its paths and
 * never overlapping. The same seed gives the same trees.
 */
export function treePositions(terrain: Terrain, seed: number = TREE_SEED, max: number = MAX_TREES): Tree[] {
  const random = mulberry32(seed);
  const base = treeBaseScale(terrain);
  const crown = TREE.crownRadius * base;
  const { plot, keepOut } = terrain;
  const trees: Tree[] = [];
  const free = (x: number, z: number, scale: number) =>
    !inside(keepOut, x, z, TREE.crownRadius * base * scale * 0.6) && trees.every((other) => Math.hypot(other.x - x, other.z - z) >= (other.scale + scale) * crown * 0.75);
  const add = (x: number, z: number) => {
    const scale = 0.75 + random() * 0.55;
    if (trees.length < max && free(x, z, scale)) trees.push({ x, z, scale, tone: Math.floor(random() * MAQUETA_PALETTE.crowns.length) });
  };

  // Street row: along the front edge of the lawn.
  const rowZ = plot.z + plot.depth / 2 - crown * 0.9;
  const step = crown * 3.4;
  const rowCount = Math.max(0, Math.floor((plot.width - 2 * crown) / step) + 1);
  const rowStart = plot.x - ((rowCount - 1) * step) / 2;
  for (let index = 0; index < rowCount; index++) add(rowStart + index * step, rowZ);

  // The rest of the lawn: random points, as many as fit up to a share of the area.
  const target = Math.min(max, Math.max(6, Math.round((plot.width * plot.depth) / (crown * crown * 22))));
  for (let attempt = 0; attempt < target * 25 && trees.length < target; attempt++) {
    const margin = crown;
    const x = plot.x - plot.width / 2 + margin + random() * Math.max(0, plot.width - 2 * margin);
    const z = plot.z - plot.depth / 2 + margin + random() * Math.max(0, plot.depth - 2 * margin);
    add(x, z);
  }
  return trees;
}

/** Where the sun is, as a position over the terrain: shadows fall to the right and behind, so the volumes read from the isometric view. */
export function sunPosition(terrain: Terrain): Vec3 {
  const reach = Math.hypot(terrain.base.width, terrain.base.depth);
  const direction: Vec3 = [-0.45, 0.78, 0.5];
  const length = Math.hypot(...direction);
  return [
    terrain.base.x + (direction[0] / length) * reach,
    (direction[1] / length) * reach,
    terrain.base.z + (direction[2] / length) * reach,
  ];
}

/** Half the side of the square the sun's shadow map must cover, so every volume of the terrain is inside. */
export function shadowReach(terrain: Terrain): number {
  return Math.hypot(terrain.base.width, terrain.base.depth) / 2;
}

/** Box around the terrain's useful area, for the camera of the orbit: the model with a share of the lawn. */
export function sceneryBounds(bounds: Bounds, terrain: Terrain): Bounds {
  const extra = Math.min(terrain.plot.width - terrain.footprint.width, terrain.plot.depth - terrain.footprint.depth) / 2;
  const share = extra * 0.7;
  return { minX: bounds.minX - share, maxX: bounds.maxX + share, minY: bounds.minY - share, maxY: bounds.maxY + share, height: bounds.height };
}
