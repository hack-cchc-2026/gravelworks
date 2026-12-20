import { ApiError, networkError } from './errors';
import { toApiError } from './http';

/**
 * Supuestos de cubicación of a project (Takeoff, `routers/supuestos.py`):
 * - `GET /api/projects/{id}/study/assumptions` → `AssumptionsOut`
 * - `PUT /api/projects/{id}/study/assumptions` `{version, values}` → `AssumptionsOut` (409 `assumptions_version_changed`)
 * - `POST /api/projects/{id}/study/assumptions:preview` `{values}` → `AssumptionsPreview`
 * The values are the method's (`defaults_centrales.yaml`); a project keeps only those it changes.
 */

/** What a supuesto moves: the plazo (seen in the preview) or the quantities (in the next cubicación). */
export type AssumptionEffect = 'plazo' | 'cubicacion';

export type AssumptionOut = {
  key: string;
  unit: string;
  /** The method's value. */
  default: number;
  /** The project's value: the default when it did not change it. */
  value: number;
  /** The method's sensitivity range (equal to the default when it has none). */
  low: number;
  high: number;
  effect: AssumptionEffect;
};

export type AssumptionsOut = { project_id: string; version: number; parameters: AssumptionOut[] };

/** The plazo of the obra by phase, in months, from the cubicated volumes. `partial` when some volume is missing. */
export type Schedule = {
  months: number | null;
  partial: boolean;
  pending_codes: string[];
  known_months: string | null;
  missing_volumes: string[];
  piles_months: string | null;
  excavation_m3: string | null;
  excavation_months: string | null;
  concrete_m3: string | null;
  concrete_months: string | null;
  finishing_months: string | null;
};

/** A partida in months tied to the plazo (aseo; arriendo, grúa, montacargas), before and after. */
export type ScheduledItem = {
  code: string;
  description: string;
  unit: string;
  quantity_before: string;
  quantity_after: string;
  unit_price: string | null;
  subtotal_before: string | null;
  subtotal_after: string | null;
};

export type AssumptionsPreview = {
  /** With the saved supuestos. */
  before: Schedule;
  /** With the values asked for, not saved. */
  after: Schedule;
  items: ScheduledItem[];
  currency: 'CLP' | 'UF' | null;
  direct_cost: string | null;
  direct_cost_delta: string | null;
  months_delta: number | null;
};

export interface SupuestosApi {
  getAssumptions(projectId: string): Promise<AssumptionsOut>;
  saveAssumptions(projectId: string, version: number, values: Record<string, number>): Promise<AssumptionsOut>;
  previewAssumptions(projectId: string, values: Record<string, number>): Promise<AssumptionsPreview>;
}

export function createHttpSupuestos(options: { baseUrl?: string; fetchFn?: typeof fetch } = {}): SupuestosApi {
  const baseUrl = (options.baseUrl ?? '/api').replace(/\/$/, '');
  const fetchFn = options.fetchFn ?? ((input, init) => fetch(input, init));
  const url = (projectId: string, suffix = '') => `${baseUrl}/projects/${encodeURIComponent(projectId)}/study/assumptions${suffix}`;

  async function json<T>(target: string, method = 'GET', body?: unknown): Promise<T> {
    let response: Response;
    try {
      response = await fetchFn(target, {
        method,
        headers: { Accept: 'application/json', ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      });
    } catch (cause) {
      throw networkError(cause);
    }
    if (!response.ok) throw toApiError(response.status, await response.text());
    return (await response.json()) as T;
  }

  return {
    getAssumptions: (projectId) => json(url(projectId)),
    saveAssumptions: (projectId, version, values) => json(url(projectId), 'PUT', { version, values }),
    previewAssumptions: (projectId, values) => json(url(projectId, ':preview'), 'POST', { values }),
  };
}

export const isVersionConflict = (error: unknown) => error instanceof ApiError && error.code === 'assumptions_version_changed';
