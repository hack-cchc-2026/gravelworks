import { useCallback, useMemo, useSyncExternalStore } from 'react';
import { createKeyedStore, isRecord, parseJson, type KeyedStore } from '../presupuesto/stores';
import { PROJECT_TYPES, REGIONS, type ProjectType } from './base';
import type { Target } from './similar';

/** "Tu proyecto", as the person typed it. A field that was never typed is `null`: it may take a suggestion. */
export type TargetSettings = {
  type: ProjectType | null;
  areaM2: number | null;
  floors: number | null;
  region: string | null;
  /** Value of the UF today, in pesos. `null` uses the default of the engine. */
  ufToday: number | null;
};

export const EMPTY_TARGET_SETTINGS: TargetSettings = { type: null, areaM2: null, floors: null, region: null, ufToday: null };

const positive = (value: unknown): number | null => (typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null);

export function readTargetSettings(raw: string | null): TargetSettings {
  const data = parseJson(raw);
  if (!isRecord(data)) return EMPTY_TARGET_SETTINGS;
  const floors = positive(data.floors);
  return {
    type: PROJECT_TYPES.find((type) => type === data.type) ?? null,
    areaM2: positive(data.areaM2),
    floors: floors !== null && Number.isInteger(floors) ? floors : null,
    region: REGIONS.find((region) => region === data.region) ?? null,
    ufToday: positive(data.ufToday),
  };
}

let store: KeyedStore<TargetSettings> | null = null;

/** `gw:comparables:<projectId>`: the data of the project to compare. Kept in this browser only. */
const getStore = () => (store ??= createKeyedStore('gw:comparables', readTargetSettings, (settings) => settings));

export type UseTargetSettings = {
  settings: TargetSettings;
  update: (patch: Partial<TargetSettings>) => void;
};

export function useTargetSettings(projectId: string): UseTargetSettings {
  const kept = getStore();
  const subscribe = useCallback((listener: () => void) => kept.subscribe(projectId, listener), [kept, projectId]);
  const settings = useSyncExternalStore(
    subscribe,
    () => kept.get(projectId),
    () => EMPTY_TARGET_SETTINGS,
  );
  return useMemo(() => ({ settings, update: (patch) => kept.set(projectId, { ...kept.get(projectId), ...patch }) }), [settings, kept, projectId]);
}

/** The kind of project a name suggests ("Edificio Las Araucarias", "Colegio San Pedro"), or `null` when it says nothing. */
export function suggestType(name: string): ProjectType | null {
  const text = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  if (/\b(colegio|escuela|liceo|jardin infantil)\b/.test(text)) return 'colegio';
  if (/\b(oficina|oficinas|corporativo)\b/.test(text)) return 'oficinas';
  if (/\b(vivienda social|poblacion|villa|quinta monroy|conjunto)\b/.test(text)) return 'vivienda-social';
  if (/\b(edificio|condominio|departamentos?|torre)\b/.test(text)) return 'edificio-habitacional';
  return null;
}

export type Suggestions = { type: ProjectType | null; areaM2: number | null };

/** What the project's own data suggests: the type from its name and the m² from the area of its slab or raft. */
export function suggestTarget(input: { name: string | undefined; area: number | null }): Suggestions {
  return { type: input.name ? suggestType(input.name) : null, areaM2: input.area !== null && input.area > 0 ? Math.round(input.area) : null };
}

export type TargetField = 'type' | 'areaM2' | 'floors' | 'region';

/** The target the engine uses: what was typed, else the suggestion. `suggested` says which fields came from a suggestion. */
export function effectiveTarget(settings: TargetSettings, suggestions: Suggestions): { target: Target; suggested: Record<TargetField, boolean> } {
  const type = settings.type ?? suggestions.type;
  const areaM2 = settings.areaM2 ?? suggestions.areaM2;
  return {
    target: { type, areaM2, floors: settings.floors, region: settings.region },
    suggested: { type: settings.type === null && type !== null, areaM2: settings.areaM2 === null && areaM2 !== null, floors: false, region: false },
  };
}
