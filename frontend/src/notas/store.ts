import { useCallback, useMemo, useSyncExternalStore } from 'react';
import { createKeyedStore, isRecord, parseJson, type KeyedStore } from '../presupuesto/stores';
import { EMPTY_NOTAS, isNotaSection, type Nota, type NotaLink, type NotasState } from './model';

function readLink(value: unknown): NotaLink | null {
  if (!isRecord(value) || typeof value.label !== 'string') return null;
  if (value.kind === 'aclaracion' && typeof value.id === 'string') return { kind: 'aclaracion', id: value.id, label: value.label };
  if (value.kind === 'partida' && typeof value.key === 'string') return { kind: 'partida', key: value.key, label: value.label };
  return null;
}

function readNota(value: unknown): Nota | null {
  if (!isRecord(value)) return null;
  const { id, section, title, text, link, fromTemplate } = value;
  if (typeof id !== 'string' || id === '' || !isNotaSection(section) || typeof title !== 'string' || typeof text !== 'string') return null;
  return { id, section, title, text, link: readLink(link), fromTemplate: fromTemplate === true };
}

/** What was saved, cleaned: a note that does not look like one is left out. */
export function readNotas(raw: string | null): NotasState {
  const data = parseJson(raw);
  if (!isRecord(data) || !Array.isArray(data.items)) return EMPTY_NOTAS;
  return { items: data.items.map(readNota).filter((nota): nota is Nota => nota !== null) };
}

let store: KeyedStore<NotasState> | null = null;

/** `gw:notas:<projectId>`: the notes of the budget. */
export const getNotasStore = () => (store ??= createKeyedStore('gw:notas', readNotas, (state) => state));

export type UseNotas = {
  state: NotasState;
  /** Applies a change to the latest saved state, so two quick changes do not overwrite each other. */
  update: (change: (state: NotasState) => NotasState) => void;
};

/** The notes of a project, kept in step with `localStorage`. */
export function useNotas(projectId: string): UseNotas {
  const keyed = getNotasStore();
  const subscribe = useCallback((listener: () => void) => keyed.subscribe(projectId, listener), [keyed, projectId]);
  const state = useSyncExternalStore(
    subscribe,
    () => keyed.get(projectId),
    () => EMPTY_NOTAS,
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
