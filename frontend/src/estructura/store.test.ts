// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { createLocalStorageStructureStore, DEFAULT_STATE, readStructureState, storageKey } from './store';

function memoryStorage(): Storage {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    getItem: (key) => data.get(key) ?? null,
    key: (index) => [...data.keys()][index] ?? null,
    removeItem: (key) => void data.delete(key),
    setItem: (key, value) => void data.set(key, value),
  };
}

describe('readStructureState', () => {
  it('starts with the defaults without data or with broken data', () => {
    expect(readStructureState(null)).toEqual(DEFAULT_STATE);
    expect(readStructureState('{nope')).toEqual(DEFAULT_STATE);
    expect(readStructureState('42')).toEqual(DEFAULT_STATE);
    expect(DEFAULT_STATE).toMatchObject({ levels: null, floorHeight: null, grade: 'G25', soilStress: 200, slabArea: null, wallLength: null });
  });

  it('keeps what is valid and repairs the rest', () => {
    const state = readStructureState(
      JSON.stringify({ levels: 3.4, floorHeight: -2, slabArea: 120, wallLength: 'x', use: 'oficina', zone: 7, soil: 'E', grade: 'G99', columns: 2, assumptions: { wallMinThickness: 0.2, nope: 1, slabDivisor: -3 } }),
    );
    expect(state).toMatchObject({ levels: 3, floorHeight: null, slabArea: 120, wallLength: null, use: 'oficina', zone: 2, soil: 'E', grade: 'G25', columns: 2 });
    expect(state.assumptions).toEqual({ wallMinThickness: 0.2 });
  });
});

describe('createLocalStorageStructureStore', () => {
  it('saves under gw:estructura:<projectId>, per project, and tells the listeners', () => {
    const storage = memoryStorage();
    const store = createLocalStorageStructureStore(storage);
    const listener = vi.fn();
    store.subscribe('p1', listener);
    store.set('p1', { ...DEFAULT_STATE, levels: 2 });
    expect(listener).toHaveBeenCalledTimes(1);
    expect(JSON.parse(storage.getItem(storageKey('p1')) ?? '{}')).toMatchObject({ levels: 2 });
    expect(storageKey('p1')).toBe('gw:estructura:p1');
    expect(store.get('p1').levels).toBe(2);
    expect(store.get('p2')).toEqual(DEFAULT_STATE);
    expect(createLocalStorageStructureStore(storage).get('p1').levels).toBe(2);
  });

  it('keeps the change in memory when the browser refuses to save', () => {
    const storage = memoryStorage();
    storage.setItem = () => {
      throw new Error('full');
    };
    const store = createLocalStorageStructureStore(storage);
    store.set('p1', { ...DEFAULT_STATE, levels: 5 });
    expect(store.get('p1').levels).toBe(5);
  });
});
