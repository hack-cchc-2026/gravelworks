import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { IS_MOCK } from '../api';
import { SEED, seedFor } from './seed';
import { STORAGE_KEY, createLocalStoragePublicosStore, getPublicosStore, readProjects, setPublicosStore } from './store';

beforeEach(() => localStorage.clear());
afterEach(() => {
  setPublicosStore(null);
  localStorage.clear();
});

describe('the example projects', () => {
  it('exist only against the in-memory API', () => {
    expect(seedFor(true)).toBe(SEED);
    expect(seedFor(false)).toEqual([]);
  });

  it('every tender has its code, its public page and its source date; Quinta Monroy has its own source', () => {
    for (const project of SEED) {
      expect(project.url).toMatch(/^https:\/\//);
      if (project.code) {
        expect(project.url).toContain(`idlicitacion=${project.code}`);
        expect(project.fetchedAt).toBeTruthy();
      }
    }
    expect(SEED.find((p) => p.name.startsWith('Quinta Monroy'))?.code).toBeUndefined();
  });

  it('are saved on the first read when the mock is on (key absent)', () => {
    const store = createLocalStoragePublicosStore(localStorage, seedFor(true));
    expect(store.get()).toHaveLength(SEED.length);
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]')).toHaveLength(SEED.length);
  });

  it('are not created when the mock is off', () => {
    const store = createLocalStoragePublicosStore(localStorage, seedFor(false));
    expect(store.get()).toEqual([]);
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
  });

  it('do not come back over saved data, not even over an empty saved list', () => {
    localStorage.setItem(STORAGE_KEY, '[]');
    expect(createLocalStoragePublicosStore(localStorage, seedFor(true)).get()).toEqual([]);

    const store = createLocalStoragePublicosStore(localStorage, seedFor(true));
    store.set([]);
    expect(createLocalStoragePublicosStore(localStorage, seedFor(true)).get()).toEqual([]);
  });

  it('follow the build: the app store seeds only when VITE_API_MOCK=1', () => {
    // CI runs the tests with and without VITE_API_MOCK=1, so this checks whichever side the build is on.
    setPublicosStore(null);
    expect(getPublicosStore().get()).toHaveLength(IS_MOCK ? SEED.length : 0);
  });
});

describe('store', () => {
  it('keeps what is set, tells the listeners and gives the same list until something changes', () => {
    const store = createLocalStoragePublicosStore(localStorage);
    let calls = 0;
    const stop = store.subscribe(() => (calls += 1));
    const first = store.get();
    expect(store.get()).toBe(first);
    store.set([{ id: 'a', name: 'Sede' }]);
    expect(calls).toBe(1);
    expect(createLocalStoragePublicosStore(localStorage).get()).toEqual([{ id: 'a', name: 'Sede' }]);
    stop();
    store.set([]);
    expect(calls).toBe(1);
  });

  it('lives in memory if the browser refuses to save', () => {
    const refusing = { getItem: () => null, setItem: () => { throw new Error('full'); }, removeItem: () => {}, clear: () => {}, key: () => null, length: 0 } as Storage;
    const store = createLocalStoragePublicosStore(refusing);
    store.set([{ id: 'a', name: 'Sede' }]);
    expect(store.get()).toEqual([{ id: 'a', name: 'Sede' }]);
  });
});

describe('readProjects', () => {
  it('skips damaged entries and invalid values instead of showing them half empty', () => {
    const raw = JSON.stringify([
      { id: 'a', name: 'Sede', manualStage: 'construccion', progress: 40, estimatedAmount: -5, tenderStage: 'otra' },
      { id: 'b' },
      'x',
      { id: 'c', name: 'Otra', progress: 140 },
    ]);
    expect(readProjects(raw)).toEqual([
      { id: 'a', name: 'Sede', manualStage: 'construccion', progress: 40 },
      { id: 'c', name: 'Otra' },
    ]);
    expect(readProjects('no es json')).toEqual([]);
    expect(readProjects('{"a":1}')).toEqual([]);
    expect(readProjects(null)).toEqual([]);
  });
});
