import { describe, expect, it, vi } from 'vitest';
import { createLocalStorageMaterialesStore, isMaterialUnit, readMaterialesState } from './store';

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

describe('readMaterialesState', () => {
  it('starts empty without data or with broken data', () => {
    expect(readMaterialesState(null)).toEqual({ items: [], losses: {}, elements: {} });
    expect(readMaterialesState('{nope')).toEqual({ items: [], losses: {}, elements: {} });
    expect(readMaterialesState('42')).toEqual({ items: [], losses: {}, elements: {} });
  });

  it('keeps valid items and losses and repairs or drops the rest', () => {
    const raw = JSON.stringify({
      items: [
        { id: 'a', conditionId: 'c', qkey: 'volume.M3', name: 'Hormigón', grade: 'G25', unit: 'm³', rate: 1 },
        { id: 'b', conditionId: 'c', qkey: 'volume.M3', name: 7, unit: 'furlong', rate: -1 },
        { id: 3, conditionId: 'c', qkey: 'volume.M3' },
        null,
      ],
      losses: { ok: 5, negative: -1, text: '5', nan: null },
      elements: { c1: 'losas', c2: 'techos' },
    });
    expect(readMaterialesState(raw)).toEqual({
      items: [
        { id: 'a', conditionId: 'c', qkey: 'volume.M3', name: 'Hormigón', kind: 'estructural', grade: 'G25', brand: '', model: '', color: '', unit: 'm³', rate: 1 },
        { id: 'b', conditionId: 'c', qkey: 'volume.M3', name: '', kind: 'estructural', grade: '', brand: '', model: '', color: '', unit: 'un', rate: null },
      ],
      losses: { ok: 5 },
      elements: { c1: 'losas' },
    });
  });
});

describe('isMaterialUnit', () => {
  it('accepts only the listed units', () => {
    expect(isMaterialUnit('kg')).toBe(true);
    expect(isMaterialUnit('M3')).toBe(false);
    expect(isMaterialUnit(3)).toBe(false);
  });
});

describe('createLocalStorageMaterialesStore', () => {
  it('adds, edits and removes materials of one project only', () => {
    const storage = memoryStorage();
    const store = createLocalStorageMaterialesStore(storage);
    const id = store.add('p1', 'c1', 'volume.M3', 'm³');
    expect(store.get('p1').items).toEqual([
      { id, conditionId: 'c1', qkey: 'volume.M3', name: '', kind: 'estructural', grade: '', brand: '', model: '', color: '', unit: 'm³', rate: null },
    ]);
    expect(store.get('p2').items).toEqual([]);

    store.update('p1', id, { name: 'Hormigón', grade: 'G25', rate: 1.05 });
    expect(store.get('p1').items[0]).toMatchObject({ name: 'Hormigón', grade: 'G25', rate: 1.05 });
    store.update('p1', id, { kind: 'terminacion', brand: 'Cordillera', model: 'Atenas', color: 'Gris' });
    expect(store.get('p1').items[0]).toMatchObject({ kind: 'terminacion', brand: 'Cordillera', model: 'Atenas', color: 'Gris' });
    expect(JSON.parse(storage.getItem('gw:materiales:p1') ?? '{}').items[0].rate).toBe(1.05);

    store.remove('p1', id);
    expect(store.get('p1').items).toEqual([]);
  });

  it('refuses an invalid rate or unit and ignores unknown ids', () => {
    const store = createLocalStorageMaterialesStore(memoryStorage());
    const id = store.add('p1', 'c1', 'volume.M3', 'm³');
    const before = store.get('p1');
    store.update('p1', id, { rate: -2 });
    store.update('p1', id, { rate: Number.NaN });
    store.update('p1', id, { unit: 'furlong' as never });
    store.update('p1', id, { kind: 'mueble' as never });
    store.update('p1', 'nope', { name: 'X' });
    store.remove('p1', 'nope');
    expect(store.get('p1')).toBe(before);
    store.update('p1', id, { rate: null });
    expect(store.get('p1').items[0]?.rate).toBeNull();
  });

  it('sets and clears the waste of a material, refusing negatives', () => {
    const store = createLocalStorageMaterialesStore(memoryStorage());
    store.setLoss('p1', 'k', 5);
    store.setLoss('p1', 'bad', -1);
    expect(store.get('p1').losses).toEqual({ k: 5 });
    store.setLoss('p1', 'k', null);
    expect(store.get('p1').losses).toEqual({});
  });

  it('moves a condition to an element and back to the one its name says', () => {
    const store = createLocalStorageMaterialesStore(memoryStorage());
    store.setElement('p1', 'c1', 'losas');
    store.setElement('p1', 'c2', 'techos' as never);
    expect(store.get('p1').elements).toEqual({ c1: 'losas' });
    store.setElement('p1', 'c1', null);
    expect(store.get('p1').elements).toEqual({});
  });

  it('returns the same object until something changes', () => {
    const store = createLocalStorageMaterialesStore(memoryStorage());
    store.add('p1', 'c1', 'volume.M3', 'm³');
    expect(store.get('p1')).toBe(store.get('p1'));
  });

  it('tells the listeners of the project and stops when asked', () => {
    const store = createLocalStorageMaterialesStore(memoryStorage());
    const listener = vi.fn();
    const stop = store.subscribe('p1', listener);
    store.add('p1', 'c1', 'volume.M3', 'm³');
    store.add('p2', 'c1', 'volume.M3', 'm³');
    expect(listener).toHaveBeenCalledTimes(1);
    stop();
    store.add('p1', 'c1', 'volume.M3', 'm³');
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('keeps working in memory when the browser refuses to save', () => {
    const storage = memoryStorage();
    storage.setItem = () => {
      throw new Error('full');
    };
    const store = createLocalStorageMaterialesStore(storage);
    const id = store.add('p1', 'c1', 'volume.M3', 'm³');
    store.update('p1', id, { name: 'Acero' });
    expect(store.get('p1').items[0]?.name).toBe('Acero');
  });

  it('works without any storage', () => {
    const store = createLocalStorageMaterialesStore(null);
    store.add('p1', 'c1', 'volume.M3', 'm³');
    expect(store.get('p1').items).toHaveLength(1);
  });
});
