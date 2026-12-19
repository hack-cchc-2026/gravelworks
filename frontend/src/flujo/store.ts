import { useCallback, useMemo, useSyncExternalStore } from 'react';
import { createKeyedStore, isRecord, parseJson } from '../presupuesto/stores';
import { DEFAULT_PARAMS, isCurve, MAX_MONTHS, MAX_RETURN_AFTER, type FlujoParams } from './model';

const isPercent = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 100;

/** The parameters from their saved text. Anything that does not look right goes back to its default. */
export function readParams(raw: string | null): FlujoParams {
  const data = parseJson(raw);
  if (!isRecord(data)) return DEFAULT_PARAMS;
  const percent = (value: unknown, fallback: number) => (isPercent(value) ? value : fallback);
  const { months, returnAfter, curve, manualAmount } = data;
  return {
    months: typeof months === 'number' && Number.isInteger(months) && months >= 1 && months <= MAX_MONTHS ? months : DEFAULT_PARAMS.months,
    advancePercent: percent(data.advancePercent, DEFAULT_PARAMS.advancePercent),
    retentionPercent: percent(data.retentionPercent, DEFAULT_PARAMS.retentionPercent),
    retentionCapPercent: percent(data.retentionCapPercent, DEFAULT_PARAMS.retentionCapPercent),
    returnAfter: typeof returnAfter === 'number' && Number.isInteger(returnAfter) && returnAfter >= 0 && returnAfter <= MAX_RETURN_AFTER ? returnAfter : null,
    curve: isCurve(curve) ? curve : DEFAULT_PARAMS.curve,
    useManual: data.useManual === true,
    manualAmount: typeof manualAmount === 'number' && Number.isFinite(manualAmount) && manualAmount > 0 ? manualAmount : null,
  };
}

type FlujoStore = ReturnType<typeof createKeyedStore<FlujoParams>>;

let store: FlujoStore | null = null;

/** `gw:flujo:<projectId>`: the parameters of the cash flow. */
const getStore = () => (store ??= createKeyedStore('gw:flujo', readParams, (params) => params));

export type UseFlujoParams = {
  params: FlujoParams;
  update: (patch: Partial<FlujoParams>) => void;
};

/** The parameters of the cash flow of a project, kept in step with `localStorage`. */
export function useFlujoParams(projectId: string): UseFlujoParams {
  const keyed = getStore();
  const subscribe = useCallback((listener: () => void) => keyed.subscribe(projectId, listener), [keyed, projectId]);
  const params = useSyncExternalStore(
    subscribe,
    () => keyed.get(projectId),
    () => DEFAULT_PARAMS,
  );
  return useMemo(() => ({ params, update: (patch) => keyed.set(projectId, { ...keyed.get(projectId), ...patch }) }), [params, keyed, projectId]);
}
