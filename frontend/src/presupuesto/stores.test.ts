import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { readApus, readSettings, useApus, usePresupuestoSettings } from './stores';

beforeEach(() => localStorage.clear());

const LINE = { id: 'l1', type: 'material', description: 'Hormigón', unit: 'm³', yield: 1.05, price: 100000 } as const;

describe('readApus', () => {
  it('reads what was saved and drops what does not look like an APU line', () => {
    const raw = JSON.stringify({
      apus: {
        'c1|volume.M3': { lines: [LINE, { ...LINE, id: 'bad', price: -1 }, { ...LINE, id: 'x', type: 'otro' }] },
        'c2|count.EA': { lines: [] },
        'c3|count.EA': 'no',
      },
    });
    expect(readApus(raw)).toEqual({ 'c1|volume.M3': { lines: [LINE] } });
  });

  it('keeps where an APU came from', () => {
    const raw = JSON.stringify({ apus: { a: { lines: [LINE], origin: 'Referencia: edificio habitacional, ejemplo' }, b: { lines: [LINE], origin: 3 } } });
    expect(readApus(raw)).toEqual({ a: { lines: [LINE], origin: 'Referencia: edificio habitacional, ejemplo' }, b: { lines: [LINE] } });
  });

  it('is empty for nothing or for broken text', () => {
    expect(readApus(null)).toEqual({});
    expect(readApus('{no')).toEqual({});
  });
});

describe('readSettings', () => {
  it('defaults to 15 %, 10 % and 0 %', () => {
    expect(readSettings(null)).toEqual({ gg: 15, utilidades: 10, imprevistos: 0, areaKey: null });
  });

  it('keeps valid percentages and falls back for the rest', () => {
    expect(readSettings(JSON.stringify({ gg: 12.5, utilidades: 400, imprevistos: 'x', areaKey: 'c|a.SM' }))).toEqual({
      gg: 12.5,
      utilidades: 10,
      imprevistos: 0,
      areaKey: 'c|a.SM',
    });
  });
});

describe('useApus', () => {
  it('saves under gw:apu:<projectId> and reads it back in a new mount', () => {
    const first = renderHook(() => useApus('p-1'));
    act(() => first.result.current.setApu('c1|volume.M3', { lines: [LINE] }));
    expect(first.result.current.apus['c1|volume.M3'].lines).toHaveLength(1);
    expect(JSON.parse(localStorage.getItem('gw:apu:p-1') ?? '')).toEqual({ apus: { 'c1|volume.M3': { lines: [LINE] } } });
    first.unmount();

    const second = renderHook(() => useApus('p-1'));
    expect(second.result.current.apus['c1|volume.M3'].lines[0].description).toBe('Hormigón');
    expect(renderHook(() => useApus('p-2')).result.current.apus).toEqual({});
  });

  it('removes the APU of a row with null or with no lines', () => {
    const { result } = renderHook(() => useApus('p-1'));
    act(() => result.current.setMany({ a: { lines: [LINE] }, b: { lines: [LINE] } }));
    act(() => result.current.setApu('a', null));
    act(() => result.current.setApu('b', { lines: [] }));
    expect(result.current.apus).toEqual({});
  });
});

describe('usePresupuestoSettings', () => {
  it('saves under gw:presupuesto:<projectId>', () => {
    const { result } = renderHook(() => usePresupuestoSettings('p-1'));
    act(() => result.current.update({ gg: 12 }));
    expect(result.current.settings.gg).toBe(12);
    expect(result.current.settings.utilidades).toBe(10);
    expect(JSON.parse(localStorage.getItem('gw:presupuesto:p-1') ?? '')).toMatchObject({ gg: 12, utilidades: 10, imprevistos: 0 });
  });
});
