import { useCallback, useMemo, useSyncExternalStore } from 'react';
import { DEFAULT_CURRENCY, isCurrency, type Currency } from './money';

/** Unit prices of one project, by `priceKey(conditionId, qkey)`. A quantity without an entry has no price. */
export type Prices = Readonly<Record<string, number>>;

/** What is saved for a project: its prices and the currency they are written in. */
export type PriceList = { prices: Prices; currency: Currency };

export const priceKey = (conditionId: string, qkey: string): string => `${conditionId}|${qkey}`;

/**
 * Where unit prices live. The backend does not keep them yet, so the app uses `localStoragePriceStore`;
 * when the API has them, only a new implementation of this interface is needed.
 */
export interface PriceStore {
  get(projectId: string): PriceList;
  /** `null` removes the price. The value must already be a finite number of zero or more. */
  set(projectId: string, conditionId: string, qkey: string, value: number | null): void;
  setCurrency(projectId: string, currency: Currency): void;
  /** Calls `listener` after every change to the project, also from another tab. Returns how to stop. */
  subscribe(projectId: string, listener: () => void): () => void;
}

const EMPTY: PriceList = { prices: {}, currency: DEFAULT_CURRENCY };

const storageKey = (projectId: string) => `gw:prices:${projectId}`;

function readPriceList(raw: string | null): PriceList {
  if (!raw) return EMPTY;
  try {
    const data: unknown = JSON.parse(raw);
    if (typeof data !== 'object' || data === null) return EMPTY;
    const { prices, currency } = data as { prices?: unknown; currency?: unknown };
    const clean: Record<string, number> = {};
    if (typeof prices === 'object' && prices !== null) {
      for (const [key, value] of Object.entries(prices)) {
        if (typeof value === 'number' && Number.isFinite(value) && value >= 0) clean[key] = value;
      }
    }
    return { prices: clean, currency: isCurrency(currency) ? currency : DEFAULT_CURRENCY };
  } catch {
    return EMPTY;
  }
}

/** Prices in `localStorage` under `gw:prices:<projectId>`. If the browser refuses to save, the change lives until the page closes. */
export function createLocalStoragePriceStore(storage: Storage | null = safeLocalStorage()): PriceStore {
  const listeners = new Map<string, Set<() => void>>();
  // Kept in memory too, so `get` returns the same object until something changes (needed by `useSyncExternalStore`).
  const cache = new Map<string, { raw: string | null; list: PriceList }>();
  // Projects whose last save failed: the browser has an older copy (or none), so the in-memory one is the truth.
  const memoryOnly = new Set<string>();

  function load(projectId: string): PriceList {
    const kept = cache.get(projectId);
    if (kept && memoryOnly.has(projectId)) return kept.list;
    let raw: string | null = null;
    try {
      raw = storage?.getItem(storageKey(projectId)) ?? null;
    } catch {
      raw = cache.get(projectId)?.raw ?? null;
    }
    const cached = cache.get(projectId);
    if (cached && cached.raw === raw) return cached.list;
    const list = readPriceList(raw);
    cache.set(projectId, { raw, list });
    return list;
  }

  function save(projectId: string, list: PriceList) {
    const raw = JSON.stringify(list);
    cache.set(projectId, { raw, list });
    try {
      storage?.setItem(storageKey(projectId), raw);
      memoryOnly.delete(projectId);
    } catch {
      // Full or blocked: the in-memory copy still serves this session.
      memoryOnly.add(projectId);
    }
    listeners.get(projectId)?.forEach((listener) => listener());
  }

  return {
    get: load,
    set(projectId, conditionId, qkey, value) {
      const current = load(projectId);
      const key = priceKey(conditionId, qkey);
      const prices = { ...current.prices };
      if (value === null) delete prices[key];
      else if (Number.isFinite(value) && value >= 0) prices[key] = value;
      else return;
      save(projectId, { ...current, prices });
    },
    setCurrency(projectId, currency) {
      save(projectId, { ...load(projectId), currency });
    },
    subscribe(projectId, listener) {
      let set = listeners.get(projectId);
      if (!set) {
        set = new Set();
        listeners.set(projectId, set);
      }
      set.add(listener);
      const onStorage = (event: StorageEvent) => {
        if (event.key === storageKey(projectId)) listener();
      };
      window.addEventListener('storage', onStorage);
      return () => {
        set.delete(listener);
        window.removeEventListener('storage', onStorage);
      };
    },
  };
}

function safeLocalStorage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

/** The store the app uses. Swap this one line for the API implementation when the backend keeps prices. */
let activeStore: PriceStore | null = null;

export function getPriceStore(): PriceStore {
  activeStore ??= createLocalStoragePriceStore();
  return activeStore;
}

/** For tests: use another store, or `null` to go back to the default one. */
export function setPriceStore(store: PriceStore | null): void {
  activeStore = store;
}

export type UsePrices = PriceList & {
  setPrice: (conditionId: string, qkey: string, value: number | null) => void;
  setCurrency: (currency: Currency) => void;
};

/** Prices and currency of a project, kept in step with the store. */
export function usePrices(projectId: string): UsePrices {
  const store = getPriceStore();
  const subscribe = useCallback((listener: () => void) => store.subscribe(projectId, listener), [store, projectId]);
  const list = useSyncExternalStore(
    subscribe,
    () => store.get(projectId),
    () => EMPTY,
  );
  return useMemo(
    () => ({
      ...list,
      setPrice: (conditionId, qkey, value) => store.set(projectId, conditionId, qkey, value),
      setCurrency: (currency) => store.setCurrency(projectId, currency),
    }),
    [list, store, projectId],
  );
}
