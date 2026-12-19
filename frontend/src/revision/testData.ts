import type { Condition, ConditionKind, Page, TakeoffResponse } from '../api/types';
import type { ItemRow } from '../itemizado/rows';
import { DEFAULT_PERCENTAGES } from '../presupuesto/summary';
import { ejemploGestion } from '../gestion/ejemplo';
import type { RevisionInput } from './input';
import { RANGOS_POR_OMISION } from './types';

export const TODAY = '2026-12-19';
export const PROJECT = 'p-1';

export const condition = (id: string, name: string, kind: ConditionKind, patch: Partial<Condition> = {}): Condition => ({
  id,
  project_id: PROJECT,
  name,
  kind,
  color: '#000000',
  height_in: null,
  width_in: null,
  depth_in: null,
  diameter_in: null,
  slope_pct: 0,
  drop_run_in: null,
  quantities: [],
  notes: null,
  sort_index: 0,
  ...patch,
});

export const row = (conditionId: string, name: string, qkey: string, value: number | null, patch: Partial<ItemRow> = {}): ItemRow => ({
  key: `${conditionId}|${qkey}`,
  conditionId,
  name,
  color: '#000000',
  kind: 'area',
  qkey,
  quantityName: qkey,
  uom: qkey.split('.')[1] ?? 'SM',
  value,
  sheets: [],
  pending: null,
  ...patch,
});

export const page = (id: string, name: string): Page => ({
  id,
  project_id: PROJECT,
  page_number: 1,
  name,
  status: 'ready',
  width_px: 100,
  height_px: 100,
  dpi: 72,
  scale: { value: 0.1, custom_value: null, source: 'preset' },
  image_url: '',
});

/** A takeoff with `count` shapes for each condition id. */
export const takeoff = (pageId: string, counts: Record<string, number>): TakeoffResponse => ({
  page: page(pageId, pageId),
  shapes: Object.entries(counts).flatMap(([conditionId, count]) =>
    Array.from({ length: count }, (_, index) => ({ id: `${pageId}-${conditionId}-${index}`, page_id: pageId, condition_id: conditionId, type: 'countItem' as const, points: [], meta: {}, z_index: 0 })),
  ),
  measurements: [],
});

/** An input where nothing is wrong and nothing is assumed: each test breaks one thing. */
export function cleanInput(patch: Partial<RevisionInput> = {}): RevisionInput {
  return {
    projectId: PROJECT,
    today: TODAY,
    rows: [],
    conditions: [],
    prices: {},
    currency: 'CLP',
    apus: {},
    pages: [],
    superseded: [],
    takeoffs: new Map(),
    materiales: null,
    cotizaciones: null,
    gestion: null,
    presupuesto: { settings: { ...DEFAULT_PERCENTAGES, areaKey: null }, saved: true },
    aclaraciones: { items: [] },
    licitacion: null,
    rangos: RANGOS_POR_OMISION,
    ...patch,
  };
}

export const gestion = () => ejemploGestion(TODAY);
