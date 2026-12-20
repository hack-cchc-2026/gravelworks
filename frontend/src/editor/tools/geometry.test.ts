// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { Condition, Shape } from '../../api/types';
import type { FitRect } from '../fit';
import {
  bezierPoints,
  drawableShapes,
  flatPoints,
  polygonRings,
  ringsToPathData,
  screenPx,
  withAlpha,
} from './geometry';

const fit: FitRect = { offset: { x: 64, y: 32 }, width: 1000, height: 500 };

function shape(partial: Partial<Shape>): Shape {
  return {
    id: 's',
    page_id: 'p',
    condition_id: 'c1',
    type: 'line',
    points: [],
    meta: {},
    z_index: 0,
    ...partial,
  };
}

function condition(id: string, color: string): Condition {
  return {
    id,
    project_id: 'pr',
    name: id,
    kind: 'linear',
    color,
    height_in: null,
    width_in: null,
    depth_in: null,
    diameter_in: null,
    slope_pct: 0,
    drop_run_in: null,
    quantities: [],
    notes: null,
    sort_index: 0,
  };
}

describe('screenPx', () => {
  it('divides by the zoom so the size stays constant on screen', () => {
    expect(screenPx(3, 1)).toBe(3);
    expect(screenPx(3, 4)).toBe(0.75);
  });

  it('treats a missing zoom as 1', () => {
    expect(screenPx(3, 0)).toBe(3);
  });
});

describe('flatPoints', () => {
  it('turns normalized points into fitted-plan pixels, without the sheet offset', () => {
    expect(
      flatPoints(
        [
          { x: 0, y: 0 },
          { x: 0.5, y: 1 },
        ],
        fit,
      ),
    ).toEqual([0, 0, 500, 500]);
  });
});

describe('bezierPoints', () => {
  it('adds the control points to points[0], since the API stores them relative to it', () => {
    const curve = shape({
      type: 'lineBezier',
      points: [
        { x: 0.2, y: 0.2 },
        { x: 0.8, y: 0.2 },
      ],
      meta: {
        control_points: [
          { x: 0.1, y: 0.4 },
          { x: 0.5, y: 0.4 },
        ],
      },
    });
    const expected = [200, 100, 300, 300, 700, 300, 800, 100];
    const result = bezierPoints(curve, fit);
    expect(result).toHaveLength(expected.length);
    result.forEach((value, i) => expect(value).toBeCloseTo(expected[i], 9));
  });

  it('falls back to the straight segment without two control points', () => {
    const curve = shape({
      type: 'lineBezier',
      points: [
        { x: 0, y: 0 },
        { x: 1, y: 1 },
      ],
      meta: { control_points: [{ x: 0.1, y: 0.1 }] },
    });
    expect(bezierPoints(curve, fit)).toEqual([0, 0, 1000, 500]);
  });
});

describe('polygonRings and ringsToPathData', () => {
  const square = [
    { x: 0, y: 0 },
    { x: 1, y: 0 },
    { x: 1, y: 1 },
    { x: 0, y: 1 },
  ];
  const hole = [
    { x: 0.25, y: 0.25 },
    { x: 0.75, y: 0.25 },
    { x: 0.75, y: 0.75 },
  ];

  it('gives the outline first and then each backout', () => {
    const rings = polygonRings(shape({ type: 'polygon', points: square, meta: { backouts: [hole] } }), fit);
    expect(rings).toHaveLength(2);
    expect(rings[0][2]).toEqual({ x: 1000, y: 500 });
    expect(rings[1][0]).toEqual({ x: 250, y: 125 });
  });

  it('ignores backouts with fewer than 3 points', () => {
    const rings = polygonRings(
      shape({ type: 'polygon', points: square, meta: { backouts: [[{ x: 0.1, y: 0.1 }]] } }),
      fit,
    );
    expect(rings).toHaveLength(1);
  });

  it('writes one closed subpath per ring, so evenodd makes the backouts holes', () => {
    const rings = polygonRings(shape({ type: 'polygon', points: square, meta: { backouts: [hole] } }), fit);
    expect(ringsToPathData(rings)).toBe('M0 0 L1000 0 L1000 500 L0 500 Z M250 125 L750 125 L750 375 Z');
  });

  it('writes nothing for a polygon without rings', () => {
    expect(ringsToPathData([])).toBe('');
  });
});

describe('withAlpha', () => {
  it('turns a hex colour into rgba', () => {
    expect(withAlpha('#1C7ED6', 0.3)).toBe('rgba(28, 126, 214, 0.3)');
    expect(withAlpha('#fff', 0.5)).toBe('rgba(255, 255, 255, 0.5)');
  });

  it('leaves anything else untouched', () => {
    expect(withAlpha('tomato', 0.3)).toBe('tomato');
  });
});

describe('drawableShapes', () => {
  const conditions = [condition('c1', '#E8590C'), condition('c2', '#2F9E44')];

  it('pairs each shape with the colour of its partida', () => {
    const result = drawableShapes([shape({ id: 'a', condition_id: 'c2' })], conditions);
    expect(result).toEqual([{ shape: expect.objectContaining({ id: 'a' }), color: '#2F9E44' }]);
  });

  it('skips shapes whose partida is missing', () => {
    const result = drawableShapes(
      [shape({ id: 'a', condition_id: 'gone' }), shape({ id: 'b', condition_id: 'c1' })],
      conditions,
    );
    expect(result.map((item) => item.shape.id)).toEqual(['b']);
  });

  it('orders by z_index, keeping the API order on ties', () => {
    const result = drawableShapes(
      [
        shape({ id: 'top', z_index: 5 }),
        shape({ id: 'first', z_index: 0 }),
        shape({ id: 'second', z_index: 0 }),
      ],
      conditions,
    );
    expect(result.map((item) => item.shape.id)).toEqual(['first', 'second', 'top']);
  });

  it('draws areas first, then lines, then count marks, whatever their z_index', () => {
    const result = drawableShapes(
      [
        shape({ id: 'mark', type: 'countItem', z_index: 0 }),
        shape({ id: 'wall', type: 'line', z_index: 0 }),
        shape({ id: 'slab', type: 'polygon', z_index: 0 }),
        shape({ id: 'curve', type: 'lineBezier', z_index: 3 }),
        shape({ id: 'high-slab', type: 'polygon', z_index: 9 }),
      ],
      conditions,
    );
    expect(result.map((item) => item.shape.id)).toEqual(['slab', 'high-slab', 'wall', 'curve', 'mark']);
  });
});
