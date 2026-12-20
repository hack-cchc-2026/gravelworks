// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { simulateMeasurements } from '../api/mockQuantities';
import type { Measurement } from '../api/types';
import {
  CONDITIONS,
  M_PER_PX,
  MURO,
  MURO_SHAPE,
  PILAR,
  PILAR_SHAPE,
  RADIER,
  RADIER_SHAPE,
  SHAPES,
  makeCondition,
  makePage,
  makeShape,
} from './fixtures';
import {
  DEFAULT_THICKNESS_M,
  MARKER_SIZE_M,
  liftSheet,
  ringArea,
  sheetProblem,
  SHEET_REASONS,
  solidVolume,
  type BoxSolid,
  type SlabSolid,
  type WallSolid,
} from './geometry';

const valueOf = (measurements: Measurement[], qkey: string) => measurements.find((m) => m.qkey === qkey)?.value ?? NaN;

describe('liftSheet: walls', () => {
  it('makes one wall per segment, as long as the segment', () => {
    const { solids } = liftSheet(makePage(), [MURO_SHAPE], CONDITIONS);
    const walls = solids as WallSolid[];
    expect(walls).toHaveLength(2);
    expect(walls[0].length).toBeCloseTo(500 * M_PER_PX, 9);
    expect(walls[1].length).toBeCloseTo(400 * M_PER_PX, 9);
    expect(walls[0].a).toEqual({ x: expect.closeTo(200 * M_PER_PX, 9), y: expect.closeTo(200 * M_PER_PX, 9) });
    expect(walls[0].height).toBeCloseTo(3.048, 9);
    expect(walls[0].thickness).toBeCloseTo(0.2032, 9);
    expect(walls[0].flags).toEqual([]);
  });

  it('length times height equals the single-face surface of the quantities', () => {
    const { solids } = liftSheet(makePage(), [MURO_SHAPE], CONDITIONS);
    const faces = (solids as WallSolid[]).reduce((sum, wall) => sum + wall.length * wall.height, 0);
    const lengths = (solids as WallSolid[]).reduce((sum, wall) => sum + wall.length, 0);

    // By hand: (12,7 m + 10,16 m) x 3,048 m.
    expect(faces).toBeCloseTo(22.86 * 3.048, 9);
    // Against the simulated backend (its unit divisors are rounded, hence the tolerance).
    const measured = simulateMeasurements(makePage(), MURO, [MURO_SHAPE]);
    expect(faces / valueOf(measured, 'surfaceAreaSingleSide.SM')).toBeCloseTo(1, 5);
    expect(lengths / valueOf(measured, 'lineLength.LM')).toBeCloseTo(1, 4);
  });

  it('uses a visible default thickness, flagged, when the partida has none', () => {
    const thin = makeCondition({ ...MURO, id: 'c-thin', width_in: null });
    const shape = makeShape({ ...MURO_SHAPE, id: 's-thin', condition_id: 'c-thin' });
    const { solids, pending } = liftSheet(makePage(), [shape], [thin]);
    const wall = solids[0] as WallSolid;
    expect(wall.thickness).toBe(DEFAULT_THICKNESS_M);
    expect(wall.flags).toContain('default_thickness');
    expect(pending).toEqual([]);
  });

  it('without height it draws the footprint flat and lists the partida', () => {
    const low = makeCondition({ ...MURO, id: 'c-low', height_in: null });
    const shape = makeShape({ ...MURO_SHAPE, id: 's-low', condition_id: 'c-low' });
    const { solids, pending } = liftSheet(makePage(), [shape], [low]);
    expect(solids).toHaveLength(2);
    for (const wall of solids as WallSolid[]) {
      expect(wall.height).toBe(0);
      expect(wall.flags).toContain('flat');
      expect(solidVolume(wall)).toBe(0);
    }
    expect(pending).toEqual([{ conditionId: 'c-low', name: 'Muro perimetral', kind: 'linear', reason: 'missing_height', shapes: 1 }]);
  });

  it('treats a zero height as missing, like the backend', () => {
    const zero = makeCondition({ ...MURO, id: 'c-zero', height_in: 0 });
    const shape = makeShape({ ...MURO_SHAPE, id: 's-zero', condition_id: 'c-zero' });
    expect(liftSheet(makePage(), [shape], [zero]).pending[0].reason).toBe('missing_height');
  });

  it('cuts a curved line in segments that add up to its length', () => {
    const curve = makeShape({
      id: 's-curve',
      condition_id: 'c-muro',
      type: 'lineBezier',
      points: [
        { x: 0.1, y: 0.5 },
        { x: 0.9, y: 0.5 },
      ],
      meta: {
        control_points: [
          { x: 0.2, y: -0.2 },
          { x: 0.6, y: -0.2 },
        ],
      },
    });
    const { solids } = liftSheet(makePage(), [curve], CONDITIONS);
    const total = (solids as WallSolid[]).reduce((sum, wall) => sum + wall.length, 0);
    const measured = simulateMeasurements(makePage(), MURO, [curve]);
    expect(solids.length).toBeGreaterThan(8);
    expect(total / valueOf(measured, 'lineLength.LM')).toBeCloseTo(1, 2);
  });
});

describe('liftSheet: slabs', () => {
  it('extrudes the outline by the thickness, minus the holes', () => {
    const { solids } = liftSheet(makePage(), [RADIER_SHAPE], CONDITIONS);
    const slab = solids[0] as SlabSolid;
    const outer = 12.7 * 10.16;
    const hole = 2.54 * 2.032;

    expect(slab.holes).toHaveLength(1);
    expect(slab.thickness).toBeCloseTo(0.2032, 9);
    expect(slab.area).toBeCloseTo(outer - hole, 9);
    // Area x thickness is the volume of the solid.
    expect(solidVolume(slab)).toBeCloseTo((outer - hole) * 0.2032, 9);

    // Same area as the quantities: area without the hole, times the thickness.
    const measured = simulateMeasurements(makePage(), RADIER, [RADIER_SHAPE]);
    const netArea = valueOf(measured, 'areaBackouts.SM');
    expect(slab.area / netArea).toBeCloseTo(1, 5);
    expect(solidVolume(slab) / (netArea * 0.2032)).toBeCloseTo(1, 5);
  });

  it('keeps the volume of a slab without holes equal to the volume quantity', () => {
    const solid = makeShape({ ...RADIER_SHAPE, id: 's-full', meta: {} });
    const { solids } = liftSheet(makePage(), [solid], CONDITIONS);
    const measured = simulateMeasurements(makePage(), RADIER, [solid]);
    expect(solidVolume(solids[0]) / valueOf(measured, 'volume.M3')).toBeCloseTo(1, 5);
  });

  it('without thickness it draws the footprint flat and lists the partida', () => {
    const bare = makeCondition({ ...RADIER, id: 'c-bare', height_in: null });
    const shape = makeShape({ ...RADIER_SHAPE, id: 's-bare', condition_id: 'c-bare' });
    const { solids, pending } = liftSheet(makePage(), [shape], [bare]);
    const slab = solids[0] as SlabSolid;
    expect(slab.thickness).toBe(0);
    expect(slab.flags).toContain('flat');
    expect(pending[0]).toMatchObject({ conditionId: 'c-bare', reason: 'missing_thickness', shapes: 1 });
  });
});

describe('liftSheet: count items', () => {
  it('makes a box with the dimensions of the partida, centered on the point', () => {
    const { solids } = liftSheet(makePage(), [PILAR_SHAPE], CONDITIONS);
    const box = solids[0] as BoxSolid;
    expect(box.width).toBeCloseTo(0.4064, 9);
    expect(box.depth).toBeCloseTo(0.4064, 9);
    expect(box.height).toBeCloseTo(3.048, 9);
    expect(box.center.x).toBeCloseTo(500 * M_PER_PX, 9);
    expect(box.center.y).toBeCloseTo(400 * M_PER_PX, 9);
    expect(box.flags).toEqual([]);
  });

  it('takes the depth from the width when the partida has none', () => {
    const square = makeCondition({ ...PILAR, id: 'c-square', depth_in: null });
    const shape = makeShape({ ...PILAR_SHAPE, id: 's-square', condition_id: 'c-square' });
    const box = liftSheet(makePage(), [shape], [square]).solids[0] as BoxSolid;
    expect(box.depth).toBeCloseTo(0.4064, 9);
  });

  it('draws a small flagged marker when a dimension is missing', () => {
    const open = makeCondition({ ...PILAR, id: 'c-open', height_in: null });
    const shape = makeShape({ ...PILAR_SHAPE, id: 's-open', condition_id: 'c-open' });
    const { solids, pending } = liftSheet(makePage(), [shape], [open]);
    const box = solids[0] as BoxSolid;
    expect([box.width, box.depth, box.height]).toEqual([MARKER_SIZE_M, MARKER_SIZE_M, MARKER_SIZE_M]);
    expect(box.flags).toContain('marker');
    expect(pending).toEqual([]);
  });
});

describe('liftSheet: what it does not invent', () => {
  it('lifts nothing on a sheet without scale and lists every partida with its reason', () => {
    const lift = liftSheet(makePage({ scale: null }), SHAPES, CONDITIONS);
    expect(lift.solids).toEqual([]);
    expect(lift.sheet).toBeNull();
    expect(lift.bounds).toBeNull();
    expect(lift.pending.map((p) => [p.conditionId, p.reason])).toEqual([
      ['c-muro', 'missing_scale'],
      ['c-radier', 'missing_scale'],
      ['c-pilar', 'missing_scale'],
    ]);
  });

  it.each([
    ['an invalid scale', { scale: { value: 0, custom_value: null, source: 'preset' as const } }, 'invalid_scale'],
    ['an invalid dpi', { dpi: 0 }, 'invalid_dpi'],
    ['a sheet without size', { width_px: null }, 'missing_size'],
  ])('lifts nothing with %s', (_name, overrides, reason) => {
    const lift = liftSheet(makePage(overrides), SHAPES, CONDITIONS);
    expect(lift.solids).toEqual([]);
    expect(new Set(lift.pending.map((p) => p.reason))).toEqual(new Set([reason]));
  });

  it('lists a shape that does not match its partida or has bad geometry', () => {
    const wrongKind = makeShape({ id: 's-wrong', condition_id: 'c-muro', type: 'polygon', points: RADIER_SHAPE.points });
    const outside = makeShape({ id: 's-out', condition_id: 'c-pilar', type: 'countItem', points: [{ x: 1.4, y: 0.2 }] });
    const short = makeShape({ id: 's-short', condition_id: 'c-muro', type: 'line', points: [{ x: 0.1, y: 0.1 }] });
    const lift = liftSheet(makePage(), [wrongKind, outside, short], CONDITIONS);
    expect(lift.solids).toEqual([]);
    expect(lift.pending).toEqual([
      { conditionId: 'c-muro', name: 'Muro perimetral', kind: 'linear', reason: 'invalid_geometry', shapes: 2 },
      { conditionId: 'c-pilar', name: 'Pilar', kind: 'count', reason: 'invalid_geometry', shapes: 1 },
    ]);
  });

  it('flags a partida with slope instead of hiding it', () => {
    const ramp = makeCondition({ ...RADIER, id: 'c-ramp', slope_pct: 10 });
    const shape = makeShape({ ...RADIER_SHAPE, id: 's-ramp', condition_id: 'c-ramp' });
    expect(liftSheet(makePage(), [shape], [ramp]).solids[0].flags).toContain('slope_ignored');
  });

  it('reports the real size of the sheet and the box around the solids', () => {
    const lift = liftSheet(makePage(), SHAPES, CONDITIONS);
    expect(lift.sheet).toEqual({ width: expect.closeTo(25.4, 9), depth: expect.closeTo(20.32, 9) });
    expect(lift.bounds?.height).toBeCloseTo(3.048, 9);
    expect(lift.bounds?.minX).toBeCloseTo(5.08 - 0.1016, 9);
    expect(lift.bounds?.maxX).toBeCloseTo(17.78 + 0.1016, 9);
  });
});

describe('sheetProblem', () => {
  it('is null for a sheet that can be converted to meters', () => {
    expect(sheetProblem(makePage())).toBeNull();
  });

  it('a sheet with no scale is missing_scale, never a default scale', () => {
    expect(sheetProblem(makePage({ scale: null }))).toBe('missing_scale');
  });

  it('a sheet with no size is missing_size, and it is checked before the scale', () => {
    expect(sheetProblem(makePage({ width_px: null }))).toBe('missing_size');
    expect(sheetProblem(makePage({ height_px: null, scale: null }))).toBe('missing_size');
    expect(sheetProblem(makePage({ width_px: 0 }))).toBe('missing_size');
  });

  it('a scale of zero, negative or not finite is invalid_scale', () => {
    for (const value of [0, -0.12, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(sheetProblem(makePage({ scale: { value, custom_value: null, source: 'preset' } })), String(value)).toBe('invalid_scale');
    }
  });

  it('a missing or non-positive dpi is invalid_dpi', () => {
    expect(sheetProblem(makePage({ dpi: null }))).toBe('invalid_dpi');
    expect(sheetProblem(makePage({ dpi: 0 }))).toBe('invalid_dpi');
  });

  it('every reason it can give stops the whole sheet', () => {
    for (const page of [makePage({ width_px: null }), makePage({ scale: null }), makePage({ dpi: null })]) {
      expect(SHEET_REASONS).toContain(sheetProblem(page));
    }
  });
});

describe('ringArea', () => {
  it('is the area of the ring, the same whichever way it is wound', () => {
    const square = [{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 3 }, { x: 0, y: 3 }];
    expect(ringArea(square)).toBe(12);
    expect(ringArea([...square].reverse())).toBe(12);
  });

  it('a degenerate ring has no area', () => {
    expect(ringArea([])).toBe(0);
    expect(ringArea([{ x: 1, y: 1 }])).toBe(0);
    expect(ringArea([{ x: 0, y: 0 }, { x: 5, y: 5 }])).toBe(0);
  });
});
