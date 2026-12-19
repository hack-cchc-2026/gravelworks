import type { Condition, Page, Shape } from '../api/types';

/**
 * Own data for the tests of the 3D view, so every number can be checked by hand. Not used by the app.
 * The sheet is 1000 x 800 px at 100 dpi, scale 0.12 paper inches per foot (1:100): one pixel is 2,54 cm.
 */
export const PROJECT_ID = 'p-3d';
export const M_PER_PX = 0.0254;

export function makePage(overrides: Partial<Page> = {}): Page {
  return {
    id: 'pg-1',
    project_id: PROJECT_ID,
    page_number: 1,
    name: 'A-101',
    status: 'ready',
    width_px: 1000,
    height_px: 800,
    dpi: 100,
    scale: { value: 0.12, custom_value: null, source: 'preset' },
    image_url: '',
    ...overrides,
  };
}

export function makeCondition(overrides: Partial<Condition> & Pick<Condition, 'id' | 'kind'>): Condition {
  return {
    project_id: PROJECT_ID,
    name: overrides.id,
    color: '#D9480F',
    height_in: null,
    width_in: null,
    depth_in: null,
    diameter_in: null,
    slope_pct: 0,
    drop_run_in: null,
    quantities: [],
    notes: null,
    sort_index: 0,
    ...overrides,
  };
}

export function makeShape(overrides: Partial<Shape> & Pick<Shape, 'id' | 'condition_id' | 'type' | 'points'>): Shape {
  return { page_id: 'pg-1', meta: {}, z_index: 0, ...overrides };
}

/** Muro: 3,048 m high (120 in), 20,32 cm thick (8 in). Radier: 20,32 cm thick. Pilar: 40,64 x 40,64 x 3,048 m. */
export const MURO = makeCondition({
  id: 'c-muro',
  name: 'Muro perimetral',
  kind: 'linear',
  color: '#D9480F',
  height_in: 120,
  width_in: 8,
  sort_index: 0,
  quantities: [
    { type: 'lineLength', uom: 'LM' },
    { type: 'surfaceAreaSingleSide', uom: 'SM' },
  ],
});

export const RADIER = makeCondition({
  id: 'c-radier',
  name: 'Radier',
  kind: 'area',
  color: '#1C7ED6',
  height_in: 8,
  sort_index: 1,
  quantities: [
    { type: 'areaBackouts', uom: 'SM' },
    { type: 'volume', uom: 'M3' },
  ],
});

export const PILAR = makeCondition({
  id: 'c-pilar',
  name: 'Pilar',
  kind: 'count',
  color: '#2F9E44',
  height_in: 120,
  width_in: 16,
  depth_in: 16,
  sort_index: 2,
  quantities: [{ type: 'count', uom: 'EA' }],
});

export const CONDITIONS: Condition[] = [MURO, RADIER, PILAR];

/** Three points, two segments: 12,7 m along x, then 10,16 m down the sheet. */
export const MURO_SHAPE = makeShape({
  id: 's-muro',
  condition_id: 'c-muro',
  type: 'line',
  points: [
    { x: 0.2, y: 0.25 },
    { x: 0.7, y: 0.25 },
    { x: 0.7, y: 0.75 },
  ],
});

/** 12,7 x 10,16 m outline with a 2,54 x 2,032 m hole. */
export const RADIER_SHAPE = makeShape({
  id: 's-radier',
  condition_id: 'c-radier',
  type: 'polygon',
  points: [
    { x: 0.2, y: 0.25 },
    { x: 0.7, y: 0.25 },
    { x: 0.7, y: 0.75 },
    { x: 0.2, y: 0.75 },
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

export const PILAR_SHAPE = makeShape({ id: 's-pilar', condition_id: 'c-pilar', type: 'countItem', points: [{ x: 0.5, y: 0.5 }] });

export const SHAPES: Shape[] = [MURO_SHAPE, RADIER_SHAPE, PILAR_SHAPE];
