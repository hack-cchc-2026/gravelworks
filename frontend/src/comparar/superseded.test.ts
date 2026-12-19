import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { createLocalStorageSupersededStore, setSupersededStore, useSupersededPages } from './superseded';

beforeEach(() => {
  localStorage.clear();
  setSupersededStore(null);
});

describe('localStorageSupersededStore', () => {
  it('starts empty', () => {
    expect(createLocalStorageSupersededStore().get('p1')).toEqual([]);
  });

  it('saves under gw:versiones:<projectId> and a new store reads it back', () => {
    const store = createLocalStorageSupersededStore();
    store.set('p1', 'pg-1', true);
    expect(JSON.parse(localStorage.getItem('gw:versiones:p1') ?? '{}')).toEqual({ superseded: ['pg-1'] });
    expect(createLocalStorageSupersededStore().get('p1')).toEqual(['pg-1']);
  });

  it('keeps projects apart, ignores repeats and takes a sheet back', () => {
    const store = createLocalStorageSupersededStore();
    store.set('p1', 'a', true);
    store.set('p1', 'a', true);
    store.set('p1', 'b', true);
    expect(store.get('p1')).toEqual(['a', 'b']);
    expect(store.get('p2')).toEqual([]);
    store.set('p1', 'a', false);
    expect(store.get('p1')).toEqual(['b']);
  });

  it('returns the same array until something changes', () => {
    const store = createLocalStorageSupersededStore();
    expect(store.get('p1')).toBe(store.get('p1'));
    store.set('p1', 'a', true);
    expect(store.get('p1')).toBe(store.get('p1'));
  });

  it('reads a broken or foreign value as nothing replaced', () => {
    localStorage.setItem('gw:versiones:p1', 'no es json');
    localStorage.setItem('gw:versiones:p2', JSON.stringify({ superseded: 'x' }));
    localStorage.setItem('gw:versiones:p3', JSON.stringify({ superseded: ['a', 3, '', 'a'] }));
    const store = createLocalStorageSupersededStore();
    expect(store.get('p1')).toEqual([]);
    expect(store.get('p2')).toEqual([]);
    expect(store.get('p3')).toEqual(['a']);
  });

  it('keeps the change in memory when the browser refuses to save', () => {
    const refusing = { getItem: () => null, setItem: () => { throw new Error('full'); } } as unknown as Storage;
    const store = createLocalStorageSupersededStore(refusing);
    store.set('p1', 'a', true);
    expect(store.get('p1')).toEqual(['a']);
  });
});

describe('useSupersededPages', () => {
  it('follows the store', () => {
    const { result } = renderHook(() => useSupersededPages('p1'));
    expect(result.current.isSuperseded('a')).toBe(false);
    act(() => result.current.setSuperseded('a', true));
    expect(result.current.isSuperseded('a')).toBe(true);
    expect(result.current.ids).toEqual(['a']);
    act(() => result.current.setSuperseded('a', false));
    expect(result.current.ids).toEqual([]);
  });
});
