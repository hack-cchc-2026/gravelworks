import { useCallback, useMemo, useSyncExternalStore } from 'react';
import { createKeyedStore, parseJson, type KeyedStore } from './stores';

/** The company is the same for every project of the browser: it is written once and kept under this key. */
const SCOPE = 'todos';

export function readCompany(raw: string | null): string {
  const data = parseJson(raw);
  return typeof data === 'string' ? data : '';
}

let store: KeyedStore<string> | null = null;
/** `gw:constructora:todos`: the name of the company that signs the PDF of the presupuesto. */
const getStore = () => (store ??= createKeyedStore('gw:constructora', readCompany, (name) => name));

/** The name of the company for the cover of the PDF, kept in the browser. */
export function useCompanyName(): [string, (name: string) => void] {
  const keyed = getStore();
  const subscribe = useCallback((listener: () => void) => keyed.subscribe(SCOPE, listener), [keyed]);
  const name = useSyncExternalStore(
    subscribe,
    () => keyed.get(SCOPE),
    () => '',
  );
  const set = useCallback((next: string) => keyed.set(SCOPE, next), [keyed]);
  return useMemo(() => [name, set], [name, set]);
}
