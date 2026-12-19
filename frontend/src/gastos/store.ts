import { useCallback, useMemo, useSyncExternalStore } from 'react';
import { createKeyedStore, isRecord, parseJson, type KeyedStore } from '../presupuesto/stores';
import { EMPTY_GASTOS, isGastoGroup, isGastoUnit, MAX_MONTHS, type GastoRow, type GastosState } from './model';

const isAmount = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0;

function readRow(value: unknown): GastoRow | null {
  if (!isRecord(value)) return null;
  const { id, group, name, quantity, unit, months, price, example } = value;
  if (typeof id !== 'string' || id === '' || typeof name !== 'string') return null;
  if (!isGastoGroup(group) || !isGastoUnit(unit)) return null;
  return {
    id,
    group,
    name,
    quantity: isAmount(quantity) ? quantity : 1,
    unit,
    months: isAmount(months) && months <= MAX_MONTHS ? months : 0,
    // A price that is not a number goes back to «no price»: it is never read as zero.
    price: isAmount(price) ? price : null,
    example: example === true,
  };
}

/** What was saved, cleaned: a row that does not look like one is left out, anything else goes back to a safe value. */
export function readGastos(raw: string | null): GastosState {
  const data = parseJson(raw);
  if (!isRecord(data)) return EMPTY_GASTOS;
  const rows = Array.isArray(data.rows) ? data.rows.map(readRow).filter((row): row is GastoRow => row !== null) : [];
  return { rows, useDetail: data.useDetail === true };
}

let store: KeyedStore<GastosState> | null = null;

/** `gw:gastos:<projectId>`: the detail of the gastos generales and whether the offer uses it. */
export const getGastosStore = () => (store ??= createKeyedStore('gw:gastos', readGastos, (state) => state));

/** For tests: forget the store so the next one reads `localStorage` again. */
export function resetGastosStore(): void {
  store = null;
}

export type UseGastos = {
  state: GastosState;
  /** Applies a change to the latest saved state, so two quick changes do not overwrite each other. */
  update: (change: (state: GastosState) => GastosState) => void;
};

/** The gastos generales of a project, kept in step with `localStorage`. */
export function useGastos(projectId: string): UseGastos {
  const keyed = getGastosStore();
  const subscribe = useCallback((listener: () => void) => keyed.subscribe(projectId, listener), [keyed, projectId]);
  const state = useSyncExternalStore(
    subscribe,
    () => keyed.get(projectId),
    () => EMPTY_GASTOS,
  );
  return useMemo(
    () => ({
      state,
      update: (change) => {
        const current = keyed.get(projectId);
        const next = change(current);
        if (next !== current) keyed.set(projectId, next);
      },
    }),
    [state, keyed, projectId],
  );
}
