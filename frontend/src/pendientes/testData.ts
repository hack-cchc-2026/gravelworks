import type { ApiClient } from '../api/client';
import type { Condition, Measurement, Page, QuantityTotal, Shape, TakeoffResponse } from '../api/types';
import { CONDITIONS, PAGES, PROJECT_ID, fixtureClient } from '../itemizado/testData';

export { PROJECT_ID };

/** A-101 has a scale, A-102 has none, A-103 failed to process. */
export const PENDING_PAGES: Page[] = [
  ...PAGES,
  { ...PAGES[0], id: 'pg-103', page_number: 3, name: 'A-103', status: 'failed', scale: null, width_px: null, height_px: null, dpi: null },
];

const base = CONDITIONS[0];

/** Muro has no height, Losa has no thickness (both are asked for), Pilar was never measured. */
export const PENDING_CONDITIONS: Condition[] = [
  { ...base, id: 'c-muro', name: 'Muro perimetral', kind: 'linear', quantities: [{ type: 'lineLength', uom: 'LM' }, { type: 'surfaceAreaSingleSide', uom: 'SM' }], sort_index: 0 },
  { ...base, id: 'c-losa', name: 'Losa de cielo', kind: 'area', quantities: [{ type: 'volume', uom: 'M3' }], sort_index: 1 },
  { ...base, id: 'c-pilar', name: 'Pilar', kind: 'count', quantities: [{ type: 'count', uom: 'EA' }], sort_index: 2 },
];

const total = (conditionId: string, qkey: string, value: number | null, measured: number, unmeasured: number): QuantityTotal => ({
  condition_id: conditionId,
  name: conditionId,
  kind: 'linear',
  qkey,
  total: value,
  measured_pages: measured,
  unmeasured_pages: unmeasured,
  warnings: [],
});

export const PENDING_TOTALS: QuantityTotal[] = [
  total('c-muro', 'lineLength.LM', 100, 1, 1),
  total('c-muro', 'surfaceAreaSingleSide.SM', null, 0, 2),
  total('c-losa', 'volume.M3', null, 0, 1),
  total('c-pilar', 'count.EA', 0, 0, 0),
];

const shape = (id: string, pageId: string, conditionId: string): Shape => ({
  id,
  page_id: pageId,
  condition_id: conditionId,
  type: 'line',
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

export const PENDING_TAKEOFFS: Record<string, TakeoffResponse> = {
  'pg-101': {
    page: PENDING_PAGES[0],
    shapes: [shape('s1', 'pg-101', 'c-muro'), shape('s2', 'pg-101', 'c-losa')],
    measurements: [
      measurement('c-muro', 'lineLength.LM', 100),
      measurement('c-muro', 'surfaceAreaSingleSide.SM', null, 'missing_dimension'),
      measurement('c-losa', 'volume.M3', null, 'missing_dimension'),
      measurement('c-pilar', 'count.EA', 0),
    ],
  },
  'pg-102': {
    page: PENDING_PAGES[1],
    shapes: [shape('s3', 'pg-102', 'c-muro')],
    measurements: [
      measurement('c-muro', 'lineLength.LM', null, 'missing_scale'),
      measurement('c-muro', 'surfaceAreaSingleSide.SM', null, 'missing_scale'),
    ],
  },
};

/** An API with the pendings above: a sheet without scale, one with error, two partidas without a dimension, one never measured. */
export function pendientesClient(overrides: Partial<ApiClient> = {}): ApiClient {
  return fixtureClient({
    listPages: async () => structuredClone(PENDING_PAGES),
    listConditions: async () => structuredClone(PENDING_CONDITIONS),
    listQuantities: async () => structuredClone(PENDING_TOTALS),
    getTakeoff: async (pageId) => structuredClone(PENDING_TAKEOFFS[pageId]),
    ...overrides,
  });
}
