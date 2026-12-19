import { beforeEach, describe, expect, it } from 'vitest';
import { createLocalStorageEntregablesStore, readState } from './store';
import { entregable } from './testData';
import { EMPTY_ENTREGABLES } from './types';

beforeEach(() => localStorage.clear());

describe('createLocalStorageEntregablesStore', () => {
  it('saves under gw:entregables:<projectId> and reads it back in another store', () => {
    const state = { items: [entregable('a', { nombre: 'Boleta', vencimiento: '2026-12-26', origen: 'simulada' })] };
    createLocalStorageEntregablesStore(localStorage).set('p-1', state);

    expect(localStorage.getItem('gw:entregables:p-1')).not.toBeNull();
    expect(localStorage.getItem('gw:entregables:p-2')).toBeNull();
    expect(createLocalStorageEntregablesStore(localStorage).get('p-1')).toEqual(state);
    expect(createLocalStorageEntregablesStore(localStorage).get('p-2')).toEqual(EMPTY_ENTREGABLES);
  });

  it('returns the very same object until something changes, as useSyncExternalStore needs', () => {
    const store = createLocalStorageEntregablesStore(localStorage);
    expect(store.get('p-1')).toBe(store.get('p-1'));
    store.set('p-1', { items: [entregable('a')] });
    expect(store.get('p-1')).toBe(store.get('p-1'));
  });

  it('tells its listeners after each change of its project only', () => {
    const store = createLocalStorageEntregablesStore(localStorage);
    let calls = 0;
    const stop = store.subscribe('p-1', () => (calls += 1));
    store.set('p-1', { items: [entregable('a')] });
    store.set('p-2', { items: [entregable('a')] });
    expect(calls).toBe(1);
    stop();
    store.set('p-1', EMPTY_ENTREGABLES);
    expect(calls).toBe(1);
  });

  it('keeps working in memory when the browser refuses to save', () => {
    const full = { getItem: () => null, setItem: () => { throw new Error('full'); } } as unknown as Storage;
    const store = createLocalStorageEntregablesStore(full);
    store.set('p-1', { items: [entregable('a')] });
    expect(store.get('p-1').items).toHaveLength(1);
  });
});

describe('readState', () => {
  it('is null for nothing or for a copy that is not an object', () => {
    expect(readState(null)).toBeNull();
    expect(readState('{no es json')).toBeNull();
    expect(readState('[1]')).toEqual({ items: [] });
    expect(readState('7')).toBeNull();
  });

  it('puts back to a safe value what does not fit, and drops what has no id or no name', () => {
    const state = readState(
      JSON.stringify({
        items: [
          { id: 'a', nombre: ' Boleta ', sobre: 'raro', estado: 'raro', vencimiento: '2026-02-31', responsableId: 7, origen: 'raro' },
          { id: 'b', nombre: '' },
          { nombre: 'sin id' },
          'texto',
        ],
      }),
    );
    expect(state?.items).toEqual([
      { id: 'a', nombre: 'Boleta', requisito: '', fuente: '', sobre: 'administrativo', responsableId: null, vencimiento: null, estado: 'pendiente', origen: 'manual' },
    ]);
  });
});
