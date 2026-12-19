import { useCallback, useMemo, useSyncExternalStore } from 'react';
import { IS_MOCK } from '../api';
import { MOCK_SEED } from '../api/mock';
import { addDays, isDay, todayOf, type Day } from '../cotizaciones/dates';
import { createKeyedStore, isRecord, parseJson, type KeyedStore } from '../presupuesto/stores';
import { machineKey, materialKey, type ManualPrice } from './costs';

/**
 * What a project keeps about its costs besides what the quotes say: the budgeted price of the lines no APU covers
 * (by line key) and the prices someone wrote by hand (by line key). `gw:costos:<projectId>`.
 */
export type CostosState = {
  budgets: Readonly<Record<string, number>>;
  prices: Readonly<Record<string, readonly ManualPrice[]>>;
};

const EMPTY: CostosState = { budgets: {}, prices: {} };

/** What `parse` returns while nothing was ever saved, so the example can show up without being written. */
const UNSAVED: CostosState = { budgets: {}, prices: {} };

const isPrice = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value > 0;

export function readCostos(raw: string | null): CostosState {
  if (raw === null) return UNSAVED;
  const data = parseJson(raw);
  if (!isRecord(data)) return EMPTY;
  const budgets: Record<string, number> = {};
  if (isRecord(data.budgets)) for (const [key, price] of Object.entries(data.budgets)) if (isPrice(price)) budgets[key] = price;
  const prices: Record<string, ManualPrice[]> = {};
  if (isRecord(data.prices)) {
    for (const [key, list] of Object.entries(data.prices)) {
      if (!Array.isArray(list)) continue;
      const clean = list.flatMap((entry): ManualPrice[] => {
        if (!isRecord(entry) || typeof entry.id !== 'string' || !isDay(entry.date) || !isPrice(entry.price)) return [];
        return [{ id: entry.id, date: entry.date, price: entry.price, note: typeof entry.note === 'string' ? entry.note : '' }];
      });
      if (clean.length > 0) prices[key] = clean;
    }
  }
  return { budgets, prices };
}

let store: KeyedStore<CostosState> | null = null;
const getStore = () => (store ??= createKeyedStore('gw:costos', readCostos, (state) => state));

/**
 * The example of the simulated app: budgeted prices for what the APUs do not cover and one price written by hand, so
 * the Costos view has something to compare on a project nobody touched. Dates count back from `today`. Never used outside the simulation.
 */
export function exampleCostos(today: Day): CostosState {
  const spec = (name: string, specification: string, unit: string) => materialKey(name, specification, unit);
  const rent = (name: string, specification: string, mode: string, unit: string) => machineKey(name, specification, mode, unit);
  return {
    budgets: {
      [spec('Hormigón premezclado', 'H25', 'm³')]: 100000,
      [spec('Acero de refuerzo', 'A630-420H', 'kg')]: 1000,
      [spec('Moldaje', 'Fenólico 18 mm', 'm²')]: 8000,
      [spec('Placa de yeso cartón', 'Genérica · ST 12,5 mm · Blanco', 'm²')]: 5000,
      [spec('Artefacto sanitario', 'Genérica · Lavamanos · Blanco', 'un')]: 80000,
      [rent('Grúa torre', 'Pluma 50 m, 1,5 t en punta', 'Por mes, con operador', 'mes')]: 6800000,
      [rent('Retroexcavadora', '', 'Por día, con operador', 'día')]: 220000,
      [rent('Camión pluma (alzaplumas)', '12 t', 'Por día, con operador', 'día')]: 260000,
      [rent('Betonera', '350 L', 'Por día, sin operador', 'día')]: 18000,
    },
    prices: {
      [spec('Acero de refuerzo', 'A630-420H', 'kg')]: [{ id: 'ej-acero-lista', date: addDays(today, -14), price: 1050, note: 'Lista de precios del proveedor' }],
    },
  };
}

const sampleProjects: ReadonlySet<string> = new Set([MOCK_SEED.projectId, MOCK_SEED.buildingProjectId]);
const examples = new Map<string, CostosState>();

/** The same object for the same day, so `useSyncExternalStore` does not loop. */
function exampleFor(projectId: string): CostosState | null {
  if (!IS_MOCK || !sampleProjects.has(projectId)) return null;
  const today = todayOf();
  let found = examples.get(today);
  if (!found) {
    found = exampleCostos(today);
    examples.set(today, found);
  }
  return found;
}

export type UseCostos = CostosState & {
  /** `null` removes the budgeted price written by hand. */
  setBudget: (key: string, price: number | null) => void;
  addPrice: (key: string, entry: ManualPrice) => void;
  removePrice: (key: string, id: string) => void;
};

/** The costs of a project kept in `localStorage`. Until something is saved, the example (simulated app only). */
export function useCostos(projectId: string): UseCostos {
  const costos = getStore();
  const subscribe = useCallback((listener: () => void) => costos.subscribe(projectId, listener), [costos, projectId]);
  const saved = useSyncExternalStore(
    subscribe,
    () => costos.get(projectId),
    () => UNSAVED,
  );
  const state = saved === UNSAVED ? (exampleFor(projectId) ?? EMPTY) : saved;
  return useMemo(() => {
    const current = (): CostosState => {
      const kept = costos.get(projectId);
      return kept === UNSAVED ? (exampleFor(projectId) ?? EMPTY) : kept;
    };
    return {
      ...state,
      setBudget(key, price) {
        const base = current();
        const budgets = { ...base.budgets };
        if (price === null) delete budgets[key];
        else if (isPrice(price)) budgets[key] = price;
        else return;
        costos.set(projectId, { ...base, budgets });
      },
      addPrice(key, entry) {
        if (!isPrice(entry.price) || !isDay(entry.date)) return;
        const base = current();
        costos.set(projectId, { ...base, prices: { ...base.prices, [key]: [...(base.prices[key] ?? []), entry] } });
      },
      removePrice(key, id) {
        const base = current();
        const list = (base.prices[key] ?? []).filter((entry) => entry.id !== id);
        const prices = { ...base.prices };
        if (list.length === 0) delete prices[key];
        else prices[key] = list;
        costos.set(projectId, { ...base, prices });
      },
    };
  }, [state, costos, projectId]);
}
