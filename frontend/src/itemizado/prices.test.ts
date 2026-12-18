import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { createLocalStoragePriceStore, priceKey, setPriceStore, usePrices } from './prices';

beforeEach(() => {
  localStorage.clear();
  setPriceStore(null);
});

describe('localStoragePriceStore', () => {
  it('starts empty, in pesos', () => {
    expect(createLocalStoragePriceStore().get('p1')).toEqual({ prices: {}, currency: 'CLP' });
  });

  it('saves under gw:prices:<projectId> and a new store reads it back', () => {
    const store = createLocalStoragePriceStore();
    store.set('p1', 'c1', 'lineLength.LM', 1500);
    store.setCurrency('p1', 'UF');

    expect(JSON.parse(localStorage.getItem('gw:prices:p1') ?? '{}')).toEqual({
      prices: { [priceKey('c1', 'lineLength.LM')]: 1500 },
      currency: 'UF',
    });
    expect(createLocalStoragePriceStore().get('p1')).toEqual({
      prices: { 'c1|lineLength.LM': 1500 },
      currency: 'UF',
    });
  });

  it('keeps projects apart', () => {
    const store = createLocalStoragePriceStore();
    store.set('p1', 'c1', 'q', 10);
    expect(store.get('p2').prices).toEqual({});
  });

  it('removes a price with null and keeps zero as a price', () => {
    const store = createLocalStoragePriceStore();
    store.set('p1', 'c1', 'q', 0);
    expect(store.get('p1').prices).toEqual({ 'c1|q': 0 });
    store.set('p1', 'c1', 'q', null);
    expect(store.get('p1').prices).toEqual({});
  });

  it('does not save a negative or non-finite value', () => {
    const store = createLocalStoragePriceStore();
    store.set('p1', 'c1', 'q', -5);
    store.set('p1', 'c1', 'q', Number.NaN);
    expect(store.get('p1').prices).toEqual({});
  });

  it('ignores damaged storage and bad entries', () => {
    localStorage.setItem('gw:prices:p1', '{not json');
    expect(createLocalStoragePriceStore().get('p1')).toEqual({ prices: {}, currency: 'CLP' });
    localStorage.setItem('gw:prices:p2', JSON.stringify({ prices: { a: 5, b: -1, c: 'x' }, currency: 'USD' }));
    expect(createLocalStoragePriceStore().get('p2')).toEqual({ prices: { a: 5 }, currency: 'CLP' });
  });

  it('returns the same object until something changes', () => {
    const store = createLocalStoragePriceStore();
    expect(store.get('p1')).toBe(store.get('p1'));
  });

  it('works in memory when the browser refuses to save', () => {
    const refusing = {
      getItem: () => null,
      setItem: () => {
        throw new Error('quota');
      },
    } as unknown as Storage;
    const store = createLocalStoragePriceStore(refusing);
    store.set('p1', 'c1', 'q', 7);
    expect(store.get('p1').prices).toEqual({ 'c1|q': 7 });
  });
});

describe('usePrices', () => {
  it('updates on set and survives a remount', () => {
    const first = renderHook(() => usePrices('p1'));
    expect(first.result.current.prices).toEqual({});
    act(() => first.result.current.setPrice('c1', 'q', 1200));
    expect(first.result.current.prices).toEqual({ 'c1|q': 1200 });
    act(() => first.result.current.setCurrency('UF'));
    expect(first.result.current.currency).toBe('UF');
    first.unmount();

    const second = renderHook(() => usePrices('p1'));
    expect(second.result.current.prices).toEqual({ 'c1|q': 1200 });
    expect(second.result.current.currency).toBe('UF');
  });
});
