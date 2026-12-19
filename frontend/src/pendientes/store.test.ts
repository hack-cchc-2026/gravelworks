import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createLocalStoragePendientesStore, setPendientesStore, usePendientesState } from './store';

beforeEach(() => {
  localStorage.clear();
  setPendientesStore(null);
});

describe('localStoragePendientesStore', () => {
  it('starts empty', () => {
    expect(createLocalStoragePendientesStore().get('p1')).toEqual({ edits: {}, resolved: [], custom: [] });
  });

  it('saves under gw:pendientes:<projectId> and a new store reads it back', () => {
    const store = createLocalStoragePendientesStore();
    store.setQuestion('p1', 'escala:pg-1', 'Otra pregunta');
    store.setResolved('p1', 'error:pg-2', true);
    const id = store.addCustom('p1', '  ¿Qué espesor tiene el radier?  ');

    const raw = JSON.parse(localStorage.getItem('gw:pendientes:p1') ?? '{}');
    expect(raw.edits).toEqual({ 'escala:pg-1': 'Otra pregunta' });
    expect(raw.resolved).toEqual(['error:pg-2']);
    expect(raw.custom).toEqual([{ id, text: '¿Qué espesor tiene el radier?' }]);
    expect(createLocalStoragePendientesStore().get('p1')).toEqual(raw);
  });

  it('keeps projects apart', () => {
    const store = createLocalStoragePendientesStore();
    store.setResolved('p1', 'x', true);
    expect(store.get('p2').resolved).toEqual([]);
  });

  it('goes back to the proposed question with null, and keeps an emptied text as empty', () => {
    const store = createLocalStoragePendientesStore();
    store.setQuestion('p1', 'escala:pg-1', '');
    expect(store.get('p1').edits).toEqual({ 'escala:pg-1': '' });
    store.setQuestion('p1', 'escala:pg-1', null);
    expect(store.get('p1').edits).toEqual({});
  });

  it('marks and unmarks as resolved without duplicates', () => {
    const store = createLocalStoragePendientesStore();
    store.setResolved('p1', 'a', true);
    store.setResolved('p1', 'a', true);
    expect(store.get('p1').resolved).toEqual(['a']);
    store.setResolved('p1', 'a', false);
    expect(store.get('p1').resolved).toEqual([]);
  });

  it('does not add an empty own query', () => {
    const store = createLocalStoragePendientesStore();
    expect(store.addCustom('p1', '   ')).toBeNull();
    expect(store.get('p1').custom).toEqual([]);
  });

  it('edits and removes an own query, and forgets its resolved mark', () => {
    const store = createLocalStoragePendientesStore();
    const id = store.addCustom('p1', 'Primera') as string;
    store.setQuestion('p1', id, 'Segunda');
    expect(store.get('p1').custom).toEqual([{ id, text: 'Segunda' }]);
    store.setResolved('p1', id, true);
    store.removeCustom('p1', id);
    expect(store.get('p1')).toEqual({ edits: {}, resolved: [], custom: [] });
  });

  it('ignores corrupt data', () => {
    localStorage.setItem('gw:pendientes:p1', '{"edits":5,"resolved":[1,"a"],"custom":[{"id":3},{"id":"propia:1","text":"ok"}]}');
    expect(createLocalStoragePendientesStore().get('p1')).toEqual({ edits: {}, resolved: ['a'], custom: [{ id: 'propia:1', text: 'ok' }] });
    localStorage.setItem('gw:pendientes:p2', 'no es json');
    expect(createLocalStoragePendientesStore().get('p2')).toEqual({ edits: {}, resolved: [], custom: [] });
  });

  it('keeps the change in memory when the browser refuses to save', () => {
    const storage = { getItem: () => null, setItem: () => { throw new Error('full'); } } as unknown as Storage;
    const store = createLocalStoragePendientesStore(storage);
    store.setResolved('p1', 'a', true);
    expect(store.get('p1').resolved).toEqual(['a']);
  });

  it('tells the listeners after a change, and stops after unsubscribe', () => {
    const store = createLocalStoragePendientesStore();
    const listener = vi.fn();
    const stop = store.subscribe('p1', listener);
    store.setResolved('p1', 'a', true);
    expect(listener).toHaveBeenCalledTimes(1);
    stop();
    store.setResolved('p1', 'b', true);
    expect(listener).toHaveBeenCalledTimes(1);
  });
});

describe('usePendientesState', () => {
  it('follows the store', () => {
    const { result } = renderHook(() => usePendientesState('p1'));
    expect(result.current.resolved).toEqual([]);
    act(() => result.current.setResolved('a', true));
    expect(result.current.resolved).toEqual(['a']);
  });
});
