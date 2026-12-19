import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createLocalStorageNamesStore, readNames, withNames } from './namesStore';

beforeEach(() => localStorage.clear());

describe('readNames', () => {
  it('reads a map of names and cleans it', () => {
    expect(readNames(JSON.stringify({ a: '  Baño ', b: '', c: 3, d: null, e: 'Cocina' }))).toEqual({ a: 'Baño', e: 'Cocina' });
  });

  it('gives an empty map for nothing, for garbage and for the wrong shape', () => {
    expect(readNames(null)).toEqual({});
    expect(readNames('{no')).toEqual({});
    expect(readNames('["a"]')).toEqual({});
    expect(readNames('3')).toEqual({});
  });
});

describe('withNames', () => {
  it('sets, replaces and removes (an empty name removes)', () => {
    expect(withNames({ a: 'Baño' }, { a: 'Cocina', b: 'Estar' })).toEqual({ a: 'Cocina', b: 'Estar' });
    expect(withNames({ a: 'Baño', b: 'Estar' }, { a: '  ' })).toEqual({ b: 'Estar' });
  });
});

describe('the local storage store', () => {
  it('keeps the names of each sheet under gw:recintos:<pageId>', () => {
    const store = createLocalStorageNamesStore(localStorage);
    store.set('page-1', { a: 'Dormitorio 1' });
    expect(JSON.parse(localStorage.getItem('gw:recintos:page-1') as string)).toEqual({ a: 'Dormitorio 1' });
    expect(store.get('page-2')).toEqual({});
    // Another store over the same storage (a reload) reads them back.
    expect(createLocalStorageNamesStore(localStorage).get('page-1')).toEqual({ a: 'Dormitorio 1' });
  });

  it('returns the same object until something changes, and tells its listeners', () => {
    const store = createLocalStorageNamesStore(localStorage);
    const first = store.get('page-1');
    expect(store.get('page-1')).toBe(first);
    const listener = vi.fn();
    const stop = store.subscribe('page-1', listener);
    store.set('page-1', { a: 'Baño' });
    expect(listener).toHaveBeenCalledTimes(1);
    expect(store.get('page-1')).toEqual({ a: 'Baño' });
    stop();
    store.set('page-1', {});
    expect(listener).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem('gw:recintos:page-1')).toBeNull();
  });

  it('follows a change made in another tab', () => {
    const store = createLocalStorageNamesStore(localStorage);
    const listener = vi.fn();
    store.subscribe('page-1', listener);
    store.get('page-1');
    localStorage.setItem('gw:recintos:page-1', JSON.stringify({ z: 'Terraza' }));
    window.dispatchEvent(new StorageEvent('storage', { key: 'gw:recintos:page-1' }));
    expect(listener).toHaveBeenCalled();
    expect(store.get('page-1')).toEqual({ z: 'Terraza' });
  });

  it('keeps the names in memory when the browser refuses to save', () => {
    const refusing = {
      getItem: () => null,
      setItem: () => {
        throw new Error('full');
      },
      removeItem: () => undefined,
    } as unknown as Storage;
    const store = createLocalStorageNamesStore(refusing);
    store.set('page-1', { a: 'Baño' });
    expect(store.get('page-1')).toEqual({ a: 'Baño' });
  });

  it('works without any storage', () => {
    const store = createLocalStorageNamesStore(null);
    store.set('page-1', { a: 'Baño' });
    expect(store.get('page-1')).toEqual({ a: 'Baño' });
  });
});
