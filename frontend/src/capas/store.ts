import { useCallback, useMemo, useSyncExternalStore } from 'react';
import type { Point } from '../api/types';
import { createKeyedStore, isRecord, parseJson, type KeyedStore } from '../presupuesto/stores';
import type { LayerRef } from './align';
import { isDiscipline, type DisciplineId } from './disciplines';

/** What a person decided about one sheet. Anything missing is inferred (see `resolve.ts`). */
export type SheetEntry = {
  discipline?: DisciplineId;
  /** The architecture sheet this one is a layer of: `undefined` is inferred, `null` is «none». */
  baseId?: string | null;
  refs?: LayerRef[];
  visible?: boolean;
  opacity?: number;
};

export type CapasState = {
  sheets: Record<string, SheetEntry>;
  /** Height of the runs of each installation in the 3D view, in meters. */
  heights: Partial<Record<DisciplineId, number>>;
};

export const EMPTY_CAPAS: CapasState = { sheets: {}, heights: {} };

export const capasStorageKey = (projectId: string) => `gw:capas:${projectId}`;

const unit = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1;
const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

function readPoint(value: unknown): Point | null {
  if (!isRecord(value) || !unit(value.x) || !unit(value.y)) return null;
  return { x: value.x, y: value.y };
}

function readRef(value: unknown): LayerRef | null {
  if (!isRecord(value)) return null;
  const layer = readPoint(value.layer);
  const base = readPoint(value.base);
  return layer && base ? { layer, base } : null;
}

function readEntry(value: unknown): SheetEntry | null {
  if (!isRecord(value)) return null;
  const entry: SheetEntry = {};
  if (isDiscipline(value.discipline)) entry.discipline = value.discipline;
  if (typeof value.baseId === 'string' || value.baseId === null) entry.baseId = value.baseId;
  if (Array.isArray(value.refs)) entry.refs = value.refs.map(readRef).filter((ref): ref is LayerRef => ref !== null).slice(0, 2);
  if (typeof value.visible === 'boolean') entry.visible = value.visible;
  if (finite(value.opacity)) entry.opacity = Math.min(1, Math.max(0.1, value.opacity));
  return entry;
}

/** What was saved, cleaned: whatever does not fit is dropped. */
export function readCapas(raw: string | null): CapasState {
  const data = parseJson(raw);
  if (!isRecord(data)) return EMPTY_CAPAS;
  const sheets: Record<string, SheetEntry> = {};
  if (isRecord(data.sheets)) {
    for (const [pageId, value] of Object.entries(data.sheets)) {
      const entry = readEntry(value);
      if (entry) sheets[pageId] = entry;
    }
  }
  const heights: CapasState['heights'] = {};
  if (isRecord(data.heights)) {
    for (const [key, value] of Object.entries(data.heights)) if (isDiscipline(key) && finite(value) && value >= -5 && value <= 30) heights[key] = value;
  }
  return { sheets, heights };
}

let store: KeyedStore<CapasState> | null = null;
/** `gw:capas:<projectId>`: the backend does not keep layers; they live in the browser. */
const getStore = () => (store ??= createKeyedStore('gw:capas', readCapas, (state) => state));

/** For tests: a fresh store (and so a fresh cache). */
export const resetCapasStore = () => {
  store = null;
};

export type UseCapas = {
  state: CapasState;
  /** Changes the entry of one sheet; `undefined` in a field goes back to the inferred value. */
  patchSheet: (pageId: string, patch: Partial<SheetEntry>) => void;
  setHeight: (discipline: DisciplineId, meters: number | null) => void;
};

export function useCapas(projectId: string): UseCapas {
  const keyed = getStore();
  const subscribe = useCallback((listener: () => void) => keyed.subscribe(projectId, listener), [keyed, projectId]);
  const state = useSyncExternalStore(
    subscribe,
    () => keyed.get(projectId),
    () => EMPTY_CAPAS,
  );
  return useMemo(
    () => ({
      state,
      patchSheet: (pageId, patch) => {
        const current = keyed.get(projectId);
        const entry = { ...current.sheets[pageId], ...patch };
        for (const key of Object.keys(entry) as (keyof SheetEntry)[]) if (entry[key] === undefined) delete entry[key];
        keyed.set(projectId, { ...current, sheets: { ...current.sheets, [pageId]: entry } });
      },
      setHeight: (discipline, meters) => {
        const current = keyed.get(projectId);
        const heights = { ...current.heights };
        if (meters === null) delete heights[discipline];
        else heights[discipline] = meters;
        keyed.set(projectId, { ...current, heights });
      },
    }),
    [state, keyed, projectId],
  );
}

/** The saved state outside React (for `cruces`). */
export const readCapasState = (projectId: string): CapasState => getStore().get(projectId);
