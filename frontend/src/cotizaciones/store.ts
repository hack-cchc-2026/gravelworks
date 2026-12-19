import { useCallback, useMemo, useSyncExternalStore } from 'react';
import { IS_MOCK } from '../api';
import { MOCK_SEED } from '../api/mock';
import { isDay, todayOf } from './dates';
import { exampleState } from './example';
import {
  EMPTY_STATE,
  KIND_OPTIONS,
  RENTAL_BASIS_OPTIONS,
  STATUS_OPTIONS,
  isValidPrice,
  type CotizacionesState,
  type Invitee,
  type ItemLink,
  type QuoteItem,
  type QuoteRequest,
  type RentalTerms,
} from './model';

/**
 * Where the requests of a project live. The backend does not keep them yet, so the app uses
 * `createLocalStorageCotizacionesStore`; when the API has them, only a new implementation of this interface is needed.
 */
export interface CotizacionesStore {
  get(projectId: string): CotizacionesState;
  /** Applies a pure change from `model.ts` and saves the result. */
  update(projectId: string, change: (state: CotizacionesState) => CotizacionesState): void;
  /** Calls `listener` after every change to the project, also from another tab. Returns how to stop. */
  subscribe(projectId: string, listener: () => void): () => void;
}

const storageKey = (projectId: string) => `gw:cotizaciones:${projectId}`;

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const text = (value: unknown): string => (typeof value === 'string' ? value : '');

function readLink(value: unknown): ItemLink | null {
  if (!isRecord(value) || typeof value.conditionId !== 'string' || typeof value.qkey !== 'string') return null;
  return { conditionId: value.conditionId, qkey: value.qkey, partida: text(value.partida), kind: text(value.kind) };
}

function readRental(value: unknown): RentalTerms | undefined {
  if (!isRecord(value)) return undefined;
  const basis = RENTAL_BASIS_OPTIONS.find((option) => option === value.basis);
  if (!basis) return undefined;
  const amount = (raw: unknown) => (typeof raw === 'number' && Number.isFinite(raw) && raw > 0 ? raw : null);
  return { basis, operator: value.operator === true, equipment: amount(value.equipment), period: amount(value.period) };
}

function readItem(value: unknown): QuoteItem | null {
  if (!isRecord(value) || typeof value.id !== 'string') return null;
  const quantity = typeof value.quantity === 'number' && Number.isFinite(value.quantity) && value.quantity > 0 ? value.quantity : null;
  const rental = readRental(value.rental);
  const item: QuoteItem = { id: value.id, description: text(value.description), spec: text(value.spec), unit: text(value.unit), quantity, link: readLink(value.link) };
  return rental ? { ...item, rental } : item;
}

function readInvitee(value: unknown): Invitee | null {
  if (!isRecord(value) || typeof value.id !== 'string') return null;
  const status = STATUS_OPTIONS.find((option) => option === value.status) ?? 'invitado';
  const prices: Record<string, number> = {};
  if (isRecord(value.prices)) {
    for (const [itemId, price] of Object.entries(value.prices)) if (typeof price === 'number' && isValidPrice(price)) prices[itemId] = price;
  }
  const notes = text(value.notes);
  const invitee: Invitee = {
    id: value.id,
    name: text(value.name),
    contact: text(value.contact),
    status,
    receivedAt: isDay(value.receivedAt) ? value.receivedAt : null,
    prices,
    // Saved before the notes existed: no field, the same as empty.
    ...(notes !== '' ? { notes } : {}),
  };
  const specialty = text(value.specialty).trim();
  return { ...invitee, ...(specialty === '' ? {} : { specialty }), ...(isDay(value.validUntil) ? { validUntil: value.validUntil } : {}) };
}

function readRequest(value: unknown): QuoteRequest | null {
  if (!isRecord(value) || typeof value.id !== 'string') return null;
  const { closingDate, confirmBy, responseDeadline } = value;
  if (!isDay(closingDate) || !isDay(confirmBy) || !isDay(responseDeadline)) return null;
  const kind = KIND_OPTIONS.find((option) => option === value.kind);
  if (!kind) return null;
  const list = (raw: unknown) => (Array.isArray(raw) ? raw : []);
  return {
    id: value.id,
    kind,
    name: text(value.name),
    closingDate,
    confirmBy,
    responseDeadline,
    items: list(value.items).map(readItem).filter((item): item is QuoteItem => item !== null),
    invitees: list(value.invitees).map(readInvitee).filter((invitee): invitee is Invitee => invitee !== null),
  };
}

/** What is saved, cleaned: anything that does not have the shape of a request is dropped. */
export function readState(raw: string | null): CotizacionesState | null {
  if (!raw) return null;
  try {
    const data: unknown = JSON.parse(raw);
    if (!isRecord(data) || !Array.isArray(data.requests)) return EMPTY_STATE;
    return { requests: data.requests.map(readRequest).filter((request): request is QuoteRequest => request !== null) };
  } catch {
    return EMPTY_STATE;
  }
}

export type StoreOptions = {
  /** What a project shows while nothing was ever saved for it (the example of the simulated app). `null` is nothing. */
  seed?: (projectId: string) => CotizacionesState | null;
};

/** State in `localStorage` under `gw:cotizaciones:<projectId>`. If the browser refuses to save, the change lives until the page closes. */
export function createLocalStorageCotizacionesStore(
  storage: Storage | null = safeLocalStorage(),
  options: StoreOptions = {},
): CotizacionesStore {
  const listeners = new Map<string, Set<() => void>>();
  // Kept in memory too, so `get` returns the same object until something changes (needed by `useSyncExternalStore`).
  const cache = new Map<string, { raw: string | null; state: CotizacionesState }>();
  // Projects whose last save failed: the browser has an older copy (or none), so the in-memory one is the truth.
  const memoryOnly = new Set<string>();

  function load(projectId: string): CotizacionesState {
    const kept = cache.get(projectId);
    if (kept && memoryOnly.has(projectId)) return kept.state;
    let raw: string | null = null;
    try {
      raw = storage?.getItem(storageKey(projectId)) ?? null;
    } catch {
      raw = cache.get(projectId)?.raw ?? null;
    }
    const cached = cache.get(projectId);
    if (cached && cached.raw === raw) return cached.state;
    const state = readState(raw) ?? options.seed?.(projectId) ?? EMPTY_STATE;
    cache.set(projectId, { raw, state });
    return state;
  }

  function save(projectId: string, state: CotizacionesState) {
    const raw = JSON.stringify(state);
    cache.set(projectId, { raw, state });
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
    update(projectId, change) {
      const current = load(projectId);
      const next = change(current);
      if (next !== current) save(projectId, next);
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

/**
 * The example only exists in the simulated app (`npm run dev:mock`) and only in its two sample projects; a real project,
 * or one created by hand, starts empty.
 */
function exampleSeed(projectId: string): CotizacionesState | null {
  if (!IS_MOCK) return null;
  return projectId === MOCK_SEED.projectId || projectId === MOCK_SEED.buildingProjectId ? exampleState(todayOf()) : null;
}

/** The store the app uses. Swap this one line for the API implementation when the backend keeps requests. */
let activeStore: CotizacionesStore | null = null;

export function getCotizacionesStore(): CotizacionesStore {
  activeStore ??= createLocalStorageCotizacionesStore(undefined, { seed: exampleSeed });
  return activeStore;
}

/** For tests: use another store, or `null` to go back to the default one. */
export function setCotizacionesStore(store: CotizacionesStore | null): void {
  activeStore = store;
}

export type UseCotizaciones = CotizacionesState & {
  update: (change: (state: CotizacionesState) => CotizacionesState) => void;
};

/** The requests of a project, kept in step with the store. */
export function useCotizaciones(projectId: string): UseCotizaciones {
  const store = getCotizacionesStore();
  const subscribe = useCallback((listener: () => void) => store.subscribe(projectId, listener), [store, projectId]);
  const state = useSyncExternalStore(
    subscribe,
    () => store.get(projectId),
    () => EMPTY_STATE,
  );
  return useMemo(() => ({ ...state, update: (change) => store.update(projectId, change) }), [state, store, projectId]);
}
