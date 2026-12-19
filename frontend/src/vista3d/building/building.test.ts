import { describe, expect, it } from 'vitest';
import type { Shape } from '../../api/types';
import { closeLift } from '../closure';
import { CONDITIONS, MURO_SHAPE, PILAR_SHAPE, RADIER_SHAPE, makeCondition, makePage, makeShape } from '../fixtures';
import { liftSheet, type SlabSolid, type WallSolid } from '../geometry';
import { PLATE_MM } from '../maqueta/maqueta';
import { openEdges } from '../maqueta/mesh';
import { buildingWarnings, maquetaLiftOf, prepareBuildingMaqueta } from './buildingMaqueta';
import { liftBuilding, sheetWeights, shapesInZone, type BuildingSolid, type SheetData } from './liftBuilding';
import { applySimilarity, similarityAngle, similarityFromPairs, similarityScale } from './similarity';
import { levelName, readLevels, suggestLevels } from './store';
import type { Level } from './types';

/** Fixture sheet: 1000 x 800 px, 2,54 cm per px, so 25,4 x 20,32 m. Muro 3,048 m high, radier 20,32 cm. */
const WALL_H = 3.048;
const SLAB_T = 0.2032;

/** The same plan drawn 0,1 of the sheet further right (2,54 m), on another sheet. */
const shift = (shape: Shape, dx: number, pageId: string): Shape =>
  makeShape({
    ...shape,
    page_id: pageId,
    points: shape.points.map((p) => ({ x: p.x + dx, y: p.y })),
    meta: { ...shape.meta, backouts: shape.meta.backouts?.map((ring) => ring.map((p) => ({ x: p.x + dx, y: p.y }))) },
  });

const PAGE_1 = makePage({ id: 'pg-1', name: 'A-101 Planta primer nivel' });
const PAGE_2 = makePage({ id: 'pg-2', page_number: 2, name: 'A-102 Planta segundo nivel' });
const SHEETS: Record<string, SheetData> = {
  'pg-1': { page: PAGE_1, shapes: [MURO_SHAPE, RADIER_SHAPE, PILAR_SHAPE] },
  'pg-2': { page: PAGE_2, shapes: [MURO_SHAPE, RADIER_SHAPE].map((shape) => shift(shape, 0.1, 'pg-2')) },
};

const level = (overrides: Partial<Level> & Pick<Level, 'id' | 'pageId'>): Level => ({ name: overrides.id, zone: null, refs: [], elevation: 0, conditionIds: null, ...overrides });

/** Two levels, tied by the two ends of the first stretch of the wall (eje 1/A and 7/A, say). */
const TWO_LEVELS: Level[] = [
  level({
    id: 'n1',
    name: 'Primer nivel',
    pageId: 'pg-1',
    refs: [
      { image: { x: 0.2, y: 0.25 }, building: null },
      { image: { x: 0.7, y: 0.25 }, building: null },
    ],
  }),
  level({
    id: 'n2',
    name: 'Segundo nivel',
    pageId: 'pg-2',
    elevation: WALL_H,
    refs: [
      { image: { x: 0.3, y: 0.25 }, building: null },
      { image: { x: 0.8, y: 0.25 }, building: null },
    ],
  }),
];

const of = (solids: BuildingSolid[], levelId: string, kind: BuildingSolid['kind']) => solids.filter((solid) => solid.levelId === levelId && solid.kind === kind);

describe('similarity from two points', () => {
  it('takes both points to their targets, with the rotation and scale between them', () => {
    const t = similarityFromPairs({ x: 1, y: 1 }, { x: 3, y: 1 }, { x: 10, y: 10 }, { x: 10, y: 14 });
    expect(t).not.toBeNull();
    if (!t) return;
    expect(applySimilarity(t, { x: 1, y: 1 })).toEqual({ x: expect.closeTo(10, 9), y: expect.closeTo(10, 9) });
    expect(applySimilarity(t, { x: 3, y: 1 })).toEqual({ x: expect.closeTo(10, 9), y: expect.closeTo(14, 9) });
    expect(similarityScale(t)).toBeCloseTo(2, 9);
    expect(similarityAngle(t)).toBeCloseTo(Math.PI / 2, 9);
    // Any other point keeps its shape: a unit step along x becomes two along y.
    expect(applySimilarity(t, { x: 2, y: 1 })).toEqual({ x: expect.closeTo(10, 9), y: expect.closeTo(12, 9) });
  });

  it('cannot be fixed by the same point twice', () => {
    expect(similarityFromPairs({ x: 1, y: 1 }, { x: 1, y: 1 }, { x: 0, y: 0 }, { x: 5, y: 0 })).toBeNull();
    expect(similarityFromPairs({ x: 1, y: 1 }, { x: 4, y: 1 }, { x: 2, y: 2 }, { x: 2, y: 2 })).toBeNull();
  });
});

describe('zone of a sheet', () => {
  const top = makeShape({ id: 'top', condition_id: 'c-muro', type: 'line', points: [{ x: 0.1, y: 0.1 }, { x: 0.3, y: 0.1 }] });
  const bottom = makeShape({ id: 'bottom', condition_id: 'c-muro', type: 'line', points: [{ x: 0.1, y: 0.7 }, { x: 0.3, y: 0.7 }] });
  // Crosses the edge of the zone at y = 0.4, but its middle (y = 0.35) is inside.
  const straddling = makeShape({ id: 'cruza', condition_id: 'c-muro', type: 'line', points: [{ x: 0.2, y: 0.25 }, { x: 0.2, y: 0.45 }] });
  const zone = { x0: 0, y0: 0, x1: 1, y1: 0.4 };

  it('keeps the shapes whose middle falls inside, also one that crosses the edge', () => {
    expect(shapesInZone([top, bottom, straddling], zone).map((shape) => shape.id)).toEqual(['top', 'cruza']);
  });

  it('gives a partida to the level that takes it as its own, and takes it out of the other levels of the sheet', () => {
    // A roof drawn over the top floor: same sheet, same zone, lifted at its own elevation.
    const sheets = { 'pg-1': { page: makePage(), shapes: [MURO_SHAPE, RADIER_SHAPE] } };
    const building = liftBuilding(
      [level({ id: 'piso', pageId: 'pg-1' }), level({ id: 'cubierta', pageId: 'pg-1', elevation: 3.2, conditionIds: ['c-radier'] })],
      sheets,
      CONDITIONS,
    );
    const ofLevel = (levelId: string) => building.solids.filter((solid) => solid.levelId === levelId);
    expect(ofLevel('piso').every((solid) => solid.conditionId === 'c-muro')).toBe(true);
    expect(ofLevel('piso').length).toBeGreaterThan(0);
    expect(ofLevel('cubierta').map((solid) => [solid.kind, solid.conditionId, solid.base])).toEqual([['slab', 'c-radier', 3.2]]);
  });

  it('a partida taken on another sheet stays in every level of this one', () => {
    const sheets = { 'pg-1': { page: makePage(), shapes: [MURO_SHAPE, RADIER_SHAPE] } };
    const building = liftBuilding([level({ id: 'piso', pageId: 'pg-1' }), level({ id: 'otra', pageId: 'pg-9', conditionIds: ['c-radier'] })], sheets, CONDITIONS);
    expect(building.solids.some((solid) => solid.conditionId === 'c-radier')).toBe(true);
  });

  it('without a zone keeps the whole sheet', () => {
    expect(shapesInZone([top, bottom], null)).toHaveLength(2);
  });

  it('lifts only the zone, so two plans of one sheet are two levels', () => {
    const page = makePage();
    const sheets = { 'pg-1': { page, shapes: [top, bottom] } };
    const building = liftBuilding(
      [level({ id: 'arriba', pageId: 'pg-1', zone }), level({ id: 'abajo', pageId: 'pg-1', zone: { x0: 0, y0: 0.5, x1: 1, y1: 1 }, elevation: 3 })],
      sheets,
      CONDITIONS,
    );
    expect(building.solids.map((solid) => solid.id)).toEqual(['arriba:top:0', 'abajo:bottom:0']);
    expect(building.solids[1].base).toBe(3);
  });
});

describe('liftBuilding', () => {
  const building = liftBuilding(TWO_LEVELS, SHEETS, CONDITIONS);

  it('aligns the second level onto the first by their reference points', () => {
    const [w1] = of(building.solids, 'n1', 'wall') as WallSolid[];
    const [w2] = of(building.solids, 'n2', 'wall') as WallSolid[];
    expect(w2.a.x).toBeCloseTo(w1.a.x, 9);
    expect(w2.a.y).toBeCloseTo(w1.a.y, 9);
    expect(w2.b.x).toBeCloseTo(w1.b.x, 9);
    expect(w2.length).toBeCloseTo(w1.length, 9);
    expect(building.levels.map((item) => item.alignment)).toEqual(['points', 'points']);
    // The first level is the system: it stays where its sheet puts it.
    expect(w1.a).toEqual({ x: expect.closeTo(0.2 * 25.4, 9), y: expect.closeTo(0.25 * 20.32, 9) });
  });

  it('stacks each level at its elevation, slabs included', () => {
    expect(of(building.solids, 'n1', 'wall').every((solid) => solid.base === 0)).toBe(true);
    expect(of(building.solids, 'n2', 'wall').every((solid) => solid.base === WALL_H)).toBe(true);
    const [slab2] = of(building.solids, 'n2', 'slab') as SlabSolid[];
    expect(slab2.base).toBe(WALL_H);
    expect(slab2.area).toBeCloseTo((of(building.solids, 'n1', 'slab')[0] as SlabSolid).area, 9);
    expect(building.levels.map((item) => item.top)).toEqual([WALL_H, 2 * WALL_H]);
  });

  it('bounds the whole building as drawn, from the plan of the first level to the top of the second', () => {
    const b = building.bounds;
    // The second level lies on the first, so the box in plan is the one of the closed first sheet, as in the Hoja mode.
    const sheet = closeLift(liftSheet(PAGE_1, SHEETS['pg-1'].shapes, CONDITIONS), CONDITIONS).bounds;
    expect(b).not.toBeNull();
    expect(b?.minX).toBeCloseTo(sheet?.minX ?? NaN, 6);
    expect(b?.maxX).toBeCloseTo(sheet?.maxX ?? NaN, 6);
    expect(b?.minY).toBeCloseTo(sheet?.minY ?? NaN, 6);
    expect(b?.maxY).toBeCloseTo(sheet?.maxY ?? NaN, 6);
    expect(b?.height).toBeCloseTo(2 * WALL_H, 9);
    expect(building.sheet).toBeNull();
  });

  it('closes each level as the Hoja mode does, then raises it: window pieces stand on the floor of their level', () => {
    const muro = makeCondition({ id: 'c-m', kind: 'linear', name: 'Tabique o muro interior', height_in: 100, width_in: 6 });
    const ventana = makeCondition({ id: 'c-v', kind: 'linear', name: 'Ventanas', height_in: 47.2441 });
    // A wall of 10,16 m with a window of 2,54 m in the middle, drawn over it.
    const shapes = [
      makeShape({ id: 'm', condition_id: 'c-m', type: 'line', points: [{ x: 0.2, y: 0.5 }, { x: 0.6, y: 0.5 }] }),
      makeShape({ id: 'v', condition_id: 'c-v', type: 'line', points: [{ x: 0.35, y: 0.5 }, { x: 0.45, y: 0.5 }] }),
    ];
    const conditions = [muro, ventana];
    const page = makePage();
    const shifted = shapes.map((shape) => shift(shape, 0.1, 'pg-1'));
    const levels = [
      level({ id: 'n1', pageId: 'pg-1', zone: { x0: 0, y0: 0, x1: 1, y1: 0.6 }, refs: [{ image: { x: 0.2, y: 0.5 }, building: null }, { image: { x: 0.6, y: 0.5 }, building: null }] }),
      level({ id: 'n2', pageId: 'pg-1', zone: { x0: 0, y0: 0.6, x1: 1, y1: 1 }, elevation: 2.6, refs: [{ image: { x: 0.3, y: 0.7 }, building: null }, { image: { x: 0.7, y: 0.7 }, building: null }] }),
    ];
    // The second plan sits lower on the same sheet (y 0,7) and 0,1 to the right.
    const lower = shifted.map((shape) => makeShape({ ...shape, id: `${shape.id}2`, points: shape.points.map((p) => ({ x: p.x, y: p.y + 0.2 })) }));
    const closed = liftBuilding(levels, { 'pg-1': { page, shapes: [...shapes, ...lower] } }, conditions);
    const hoja = closeLift(liftSheet(page, shapes, conditions), conditions);
    const pieces = (levelId: string) => closed.solids.filter((solid) => solid.levelId === levelId);
    expect(pieces('n1')).toHaveLength(hoja.solids.length);
    expect(pieces('n2')).toHaveLength(hoja.solids.length);
    const role = (levelId: string, name: string) => pieces(levelId).find((solid) => solid.role === name) as WallSolid;
    expect(role('n1', 'sill').base).toBe(0);
    expect(role('n2', 'sill').base).toBeCloseTo(2.6, 9);
    expect(role('n2', 'glass').base).toBeCloseTo(2.6 + 0.9, 9);
    expect(role('n2', 'lintel').base).toBeCloseTo(2.6 + 2.1, 9);
    // The drawn ends of every wall move with the level: the second level lies exactly on the first.
    const upper = pieces('n2');
    pieces('n1').forEach((solid, index) => {
      const twin = upper[index];
      if (solid.kind !== 'wall' || twin.kind !== 'wall') return;
      expect(twin.role).toBe(solid.role);
      const [mine, theirs] = [solid.display ?? solid, twin.display ?? twin];
      expect(theirs.a.x).toBeCloseTo(mine.a.x, 9);
      expect(theirs.a.y).toBeCloseTo(mine.a.y, 9);
      expect(theirs.b.x).toBeCloseTo(mine.b.x, 9);
      expect(theirs.length).toBeCloseTo(mine.length, 9);
    });
    // Only the measured pieces count: the glass, the lintel and the second half of the wall are added to close it.
    expect(closed.levels[0].solids).toBe(2);
  });

  it('gives every solid a unique id and its level, even when a sheet repeats', () => {
    const repeated = liftBuilding(
      [level({ id: 'a', pageId: 'pg-1' }), level({ id: 'b', pageId: 'pg-1', elevation: WALL_H }), level({ id: 'c', pageId: 'pg-1', elevation: 2 * WALL_H })],
      SHEETS,
      CONDITIONS,
    );
    const ids = repeated.solids.map((solid) => solid.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(repeated.solids.filter((solid) => solid.levelId === 'c')).toHaveLength(4);
  });

  it('without two points a level keeps its sheet position', () => {
    const loose = liftBuilding([TWO_LEVELS[0], { ...TWO_LEVELS[1], refs: [] }], SHEETS, CONDITIONS);
    expect(loose.levels[1].alignment).toBe('identity');
    const [w2] = of(loose.solids, 'n2', 'wall') as WallSolid[];
    expect(w2.a.x).toBeCloseTo(0.3 * 25.4, 9);
  });

  it('says when a level floats over the one below and when no slab closes the top', () => {
    expect(building.notes).toEqual([{ kind: 'no_roof', topSlabLevelId: 'n2' }]);
    const floating = liftBuilding([TWO_LEVELS[0], { ...TWO_LEVELS[1], elevation: 3.5 }], SHEETS, CONDITIONS);
    expect(floating.notes[0]).toEqual({ kind: 'gap', levelId: 'n2', belowId: 'n1', meters: expect.closeTo(3.5 - WALL_H, 9) });
    expect(buildingWarnings(floating)[0]).toBe('Segundo nivel queda 45 cm sobre los muros de Primer nivel: revisa su cota.');
  });

  it('a slab on top of the highest walls is the roof', () => {
    const roofSheet: SheetData = { page: makePage({ id: 'pg-3' }), shapes: [RADIER_SHAPE] };
    const roofed = liftBuilding([...TWO_LEVELS, level({ id: 'n3', name: 'Cubierta', pageId: 'pg-3', elevation: 2 * WALL_H })], { ...SHEETS, 'pg-3': roofSheet }, CONDITIONS);
    expect(roofed.notes).toEqual([]);
  });

  it('a level without scale stays out and is named, the rest is still built', () => {
    const sheets = { ...SHEETS, 'pg-2': { ...SHEETS['pg-2'], page: makePage({ id: 'pg-2', scale: null }) } };
    const partial = liftBuilding(TWO_LEVELS, sheets, CONDITIONS);
    expect(partial.levels[1].problem).toBe('missing_scale');
    expect(partial.solids.every((solid) => solid.levelId === 'n1')).toBe(true);
    expect(partial.pending.some((item) => item.reason === 'missing_scale')).toBe(true);
    expect(maquetaLiftOf(partial).pending.some((item) => item.reason === 'missing_scale')).toBe(false);
    expect(buildingWarnings(partial)[0]).toBe('Quedan fuera por no tener escala o tamaño: Segundo nivel.');
    expect(prepareBuildingMaqueta(partial, new Set()).maqueta).not.toBeNull();
  });

  it('a level whose sheet is not loaded is listed as missing', () => {
    const missing = liftBuilding([level({ id: 'x', pageId: 'pg-9' })], SHEETS, CONDITIONS);
    expect(missing.levels[0].missing).toBe(true);
    expect(missing.solids).toEqual([]);
    expect(missing.bounds).toBeNull();
  });
});

describe('maqueta of the building', () => {
  it('is one closed shell per piece, two storeys high, on its plate', () => {
    const building = liftBuilding(TWO_LEVELS, SHEETS, CONDITIONS);
    const { maqueta } = prepareBuildingMaqueta(building, new Set());
    expect(maqueta).not.toBeNull();
    if (!maqueta) return;
    for (const shell of maqueta.shells) expect(openEdges(shell)).toBe(0);
    // Walls of both levels (2 stretches each), both slabs and the pilar of the first level, then the plate.
    expect(maqueta.pieces).toBe(7);
    const k = 1000 / maqueta.denominator;
    expect(maqueta.size.z).toBeCloseTo(2 * WALL_H * k + PLATE_MM, 6);
    expect(SLAB_T * k).toBeGreaterThan(1.2);
  });

  it('leaves out the partidas hidden in the view', () => {
    const building = liftBuilding(TWO_LEVELS, SHEETS, CONDITIONS);
    const { maqueta } = prepareBuildingMaqueta(building, new Set(['c-muro', 'c-pilar']));
    expect(maqueta?.pieces).toBe(2);
  });
});

describe('weights of the backend totals', () => {
  it('a typical floor counts once per level and a sheet split in zones once', () => {
    const weights = sheetWeights([
      level({ id: 'a', pageId: 'tipo' }),
      level({ id: 'b', pageId: 'tipo' }),
      level({ id: 'c', pageId: 'doble', zone: { x0: 0, y0: 0, x1: 1, y1: 0.5 } }),
      level({ id: 'd', pageId: 'doble', zone: { x0: 0, y0: 0.5, x1: 1, y1: 1 } }),
    ]);
    expect(Object.fromEntries(weights)).toEqual({ tipo: 2, doble: 1 });
  });
});

describe('levels store helpers', () => {
  it('suggests one level per floor plan sheet, every 2,5 m', () => {
    let n = 0;
    const pages = [
      makePage({ id: 'e', page_number: 3, name: 'ARQ-03 Elevaciones' }),
      makePage({ id: 'b', page_number: 2, name: 'ARQ-02 Plantas segundo y tercer nivel' }),
      makePage({ id: 'a', page_number: 1, name: 'ARQ-01 PLANTA primer nivel' }),
    ];
    expect(suggestLevels(pages, () => `id${(n += 1)}`)).toEqual([
      { id: 'id1', name: 'Primer nivel', pageId: 'a', zone: null, refs: [], elevation: 0, conditionIds: null },
      { id: 'id2', name: 'Segundo nivel', pageId: 'b', zone: null, refs: [], elevation: 2.5, conditionIds: null },
    ]);
    expect(levelName(10)).toBe('Nivel 11');
  });

  it('reads what was saved and drops what does not fit', () => {
    const raw = JSON.stringify({
      levels: [
        { id: 'a', name: 'Uno', pageId: 'p', zone: { x0: 0.5, y0: 0, x1: 0.2, y1: 1 }, refs: [{ image: { x: 2, y: 0 } }, { image: { x: 0.5, y: 0.5 }, building: { x: 3, y: 'no' } }], elevation: 'alto', conditionIds: [3] },
        { id: 'b', name: 'Cubierta', pageId: 'p', zone: null, refs: [], elevation: 7.32, conditionIds: ['c-cub'] },
        { name: 'sin id', pageId: 'p' },
      ],
    });
    expect(readLevels(raw)).toEqual({
      levels: [
        { id: 'a', name: 'Uno', pageId: 'p', zone: null, refs: [{ image: { x: 0.5, y: 0.5 }, building: null }], elevation: 0, conditionIds: null },
        { id: 'b', name: 'Cubierta', pageId: 'p', zone: null, refs: [], elevation: 7.32, conditionIds: ['c-cub'] },
      ],
    });
    expect(readLevels('{roto')).toBeNull();
  });
});
