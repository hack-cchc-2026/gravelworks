import type { ApiClient } from '../api/client';
import { createMockClient } from '../api/mock';
import type { Condition, Measurement, Page, QuantityTotal, Shape, TakeoffResponse } from '../api/types';

/** Fixed data for the itemizado tests, so every number can be checked by hand. Not used by the app. */
export const PROJECT_ID = 'p-1';

const page = (id: string, number: number, name: string, scaled: boolean): Page => ({
  id,
  project_id: PROJECT_ID,
  page_number: number,
  name,
  status: 'ready',
  width_px: 1000,
  height_px: 800,
  dpi: 100,
  scale: scaled ? { value: 0.12, custom_value: null, source: 'preset' } : null,
  image_url: '',
});

export const PAGES: Page[] = [page('pg-101', 1, 'A-101', true), page('pg-102', 2, 'A-102', false)];

const condition = (id: string, name: string, kind: Condition['kind'], color: string, quantities: Condition['quantities'], sort: number): Condition => ({
  id,
  project_id: PROJECT_ID,
  name,
  kind,
  color,
  height_in: null,
  width_in: null,
  depth_in: null,
  diameter_in: null,
  slope_pct: 0,
  drop_run_in: null,
  quantities,
  notes: null,
  sort_index: sort,
});

export const CONDITIONS: Condition[] = [
  condition('c-muro', 'Muro perimetral', 'linear', '#D9480F', [{ type: 'lineLength', uom: 'LM' }, { type: 'surfaceAreaSingleSide', uom: 'SM' }], 0),
  condition('c-radier', 'Radier', 'area', '#1C7ED6', [{ type: 'areaNoBackouts', uom: 'SM' }], 1),
  condition('c-cielo', 'Cielo', 'area', '#2F9E44', [{ type: 'areaNoBackouts', uom: 'SM' }], 2),
];

export const MURO_LM = 'c-muro|lineLength.LM';
export const MURO_SM = 'c-muro|surfaceAreaSingleSide.SM';
export const RADIER = 'c-radier|areaNoBackouts.SM';
export const CIELO = 'c-cielo|areaNoBackouts.SM';

const total = (conditionId: string, name: string, kind: Condition['kind'], qkey: string, value: number | null, unmeasured = 0): QuantityTotal => ({
  condition_id: conditionId,
  name,
  kind,
  qkey,
  total: value,
  measured_pages: value === null ? 0 : 1,
  unmeasured_pages: unmeasured,
  warnings: [],
});

/** Muro: 100 m and 250 m². Radier: 40,5 m². Cielo: only on A-102, which has no scale, so it is not measured. */
export const TOTALS: QuantityTotal[] = [
  total('c-muro', 'Muro perimetral', 'linear', 'lineLength.LM', 100),
  total('c-muro', 'Muro perimetral', 'linear', 'surfaceAreaSingleSide.SM', 250),
  total('c-radier', 'Radier', 'area', 'areaNoBackouts.SM', 40.5),
  total('c-cielo', 'Cielo', 'area', 'areaNoBackouts.SM', null, 1),
];

const shape = (id: string, pageId: string, conditionId: string, type: Shape['type']): Shape => ({
  id,
  page_id: pageId,
  condition_id: conditionId,
  type,
  points: [],
  meta: {},
  z_index: 0,
});

const measurement = (conditionId: string, qkey: string, value: number | null, reason: string | null = null): Measurement => ({
  condition_id: conditionId,
  qkey,
  value,
  reason,
  warnings: [],
});

export const TAKEOFFS: Record<string, TakeoffResponse> = {
  'pg-101': {
    page: PAGES[0],
    shapes: [shape('s1', 'pg-101', 'c-muro', 'line'), shape('s2', 'pg-101', 'c-radier', 'polygon')],
    measurements: [
      measurement('c-muro', 'lineLength.LM', 100),
      measurement('c-muro', 'surfaceAreaSingleSide.SM', 250),
      measurement('c-radier', 'areaNoBackouts.SM', 40.5),
      measurement('c-cielo', 'areaNoBackouts.SM', 0),
    ],
  },
  'pg-102': {
    page: PAGES[1],
    shapes: [shape('s3', 'pg-102', 'c-cielo', 'polygon')],
    measurements: [
      measurement('c-muro', 'lineLength.LM', null, 'missing_scale'),
      measurement('c-muro', 'surfaceAreaSingleSide.SM', null, 'missing_scale'),
      measurement('c-radier', 'areaNoBackouts.SM', null, 'missing_scale'),
      measurement('c-cielo', 'areaNoBackouts.SM', null, 'missing_scale'),
    ],
  },
};

/** An API that answers with the fixed data above and the in-memory mock for everything else. */
export function fixtureClient(overrides: Partial<ApiClient> = {}): ApiClient {
  return {
    ...createMockClient(),
    getProject: async () => ({ id: PROJECT_ID, name: 'Sede vecinal Pudahuel', created_at: '2026-12-18T15:00:00Z' }),
    listPages: async () => structuredClone(PAGES),
    listConditions: async () => structuredClone(CONDITIONS),
    listQuantities: async () => structuredClone(TOTALS),
    getTakeoff: async (pageId) => structuredClone(TAKEOFFS[pageId]),
    ...overrides,
  };
}
