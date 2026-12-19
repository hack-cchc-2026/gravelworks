import { useCallback, useMemo, useSyncExternalStore } from 'react';
import { createKeyedStore, isRecord, parseJson, type KeyedStore } from '../presupuesto/stores';

/** Folded groups of a project by screen: `{ presupuesto: ['muros'], materiales: [] }`. */
type Folded = Readonly<Record<string, readonly string[]>>;

const EMPTY: Folded = {};

export function readFolded(raw: string | null): Folded {
  const data = parseJson(raw);
  if (!isRecord(data)) return EMPTY;
  const clean: Record<string, string[]> = {};
  for (const [scope, ids] of Object.entries(data)) {
    if (Array.isArray(ids)) clean[scope] = ids.filter((id): id is string => typeof id === 'string');
  }
  return clean;
}

let store: KeyedStore<Folded> | null = null;
/** `gw:plegado:<projectId>`: the groups the person folded, so they stay folded on the next visit. */
const getStore = () => (store ??= createKeyedStore('gw:plegado', readFolded, (folded) => folded));

export type CollapsedGroups = {
  isFolded: (id: string) => boolean;
  toggle: (id: string) => void;
};

/** Which groups of a screen are folded in a project, kept in the browser. */
export function useCollapsedGroups(projectId: string, scope: string): CollapsedGroups {
  const keyed = getStore();
  const subscribe = useCallback((listener: () => void) => keyed.subscribe(projectId, listener), [keyed, projectId]);
  const folded = useSyncExternalStore(
    subscribe,
    () => keyed.get(projectId),
    () => EMPTY,
  );
  return useMemo(() => {
    const ids = folded[scope] ?? [];
    return {
      isFolded: (id) => ids.includes(id),
      toggle(id) {
        const current = keyed.get(projectId);
        const now = current[scope] ?? [];
        keyed.set(projectId, { ...current, [scope]: now.includes(id) ? now.filter((other) => other !== id) : [...now, id] });
      },
    };
  }, [folded, keyed, projectId, scope]);
}
