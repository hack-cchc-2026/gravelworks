// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  SIN_FILTRO,
  SIN_RESPONSABLE,
  addEntregable,
  agruparPorSobre,
  cifras,
  estaVencido,
  filtrar,
  removeEntregable,
  resumenCorto,
  responsableVigente,
  textoPlazo,
  updateEntregable,
  vencimientoPorDefecto,
} from './model';
import { HOY, entregable } from './testData';
import { EMPTY_ENTREGABLES } from './types';

describe('vencimientoPorDefecto', () => {
  it('is two days before the closing, even across a month', () => {
    expect(vencimientoPorDefecto('2026-12-28')).toBe('2026-12-26');
    expect(vencimientoPorDefecto('2027-01-01')).toBe('2026-12-30');
  });
  it('is none while the closing is not set', () => {
    expect(vencimientoPorDefecto(null)).toBeNull();
  });
});

describe('estaVencido', () => {
  it('is late only when the day passed and it is not ready or delivered', () => {
    expect(estaVencido({ vencimiento: '2026-12-17', estado: 'pendiente' }, HOY)).toBe(true);
    expect(estaVencido({ vencimiento: '2026-12-17', estado: 'en-preparacion' }, HOY)).toBe(true);
    expect(estaVencido({ vencimiento: '2026-12-17', estado: 'listo' }, HOY)).toBe(false);
    expect(estaVencido({ vencimiento: '2026-12-17', estado: 'entregado' }, HOY)).toBe(false);
  });
  it('is not late on the same day, in the future or without a date', () => {
    expect(estaVencido({ vencimiento: HOY, estado: 'pendiente' }, HOY)).toBe(false);
    expect(estaVencido({ vencimiento: '2026-12-30', estado: 'pendiente' }, HOY)).toBe(false);
    expect(estaVencido({ vencimiento: null, estado: 'pendiente' }, HOY)).toBe(false);
  });
});

describe('cifras and resumenCorto', () => {
  const items = [
    entregable('a', { estado: 'listo', vencimiento: '2026-12-01' }),
    entregable('b', { estado: 'entregado' }),
    entregable('c', { vencimiento: '2026-12-10' }),
    entregable('d', { estado: 'en-preparacion', vencimiento: '2026-12-30' }),
  ];

  it('counts the ready ones (ready and delivered) and the late ones', () => {
    expect(cifras(items, HOY)).toEqual({ total: 4, listos: 2, entregados: 1, vencidos: 1 });
  });

  it('says it in one sentence', () => {
    expect(resumenCorto(items, HOY)).toBe('2 de 4 listos, 1 vencido');
    expect(resumenCorto([entregable('a', { estado: 'listo' })], HOY)).toBe('1 de 1 listos');
    expect(resumenCorto([], HOY)).toBe('Sin entregables todavía.');
  });
});

describe('filtrar', () => {
  const equipo = [{ id: 'p1' }, { id: 'p2' }];
  const items = [
    entregable('a', { responsableId: 'p1' }),
    entregable('b', { responsableId: 'p2', estado: 'listo' }),
    entregable('c', { responsableId: null }),
    entregable('d', { responsableId: 'borrada', estado: 'listo' }),
  ];
  const ids = (list: { id: string }[]) => list.map((item) => item.id);

  it('shows everything without a filter', () => {
    expect(ids(filtrar(items, SIN_FILTRO, equipo))).toEqual(['a', 'b', 'c', 'd']);
  });
  it('filters by person, by state and by both', () => {
    expect(ids(filtrar(items, { ...SIN_FILTRO, responsable: 'p1' }, equipo))).toEqual(['a']);
    expect(ids(filtrar(items, { ...SIN_FILTRO, estado: 'listo' }, equipo))).toEqual(['b', 'd']);
    expect(ids(filtrar(items, { responsable: 'p2', estado: 'listo' }, equipo))).toEqual(['b']);
  });
  it('treats a person who left the team as nobody', () => {
    expect(ids(filtrar(items, { ...SIN_FILTRO, responsable: SIN_RESPONSABLE }, equipo))).toEqual(['c', 'd']);
    expect(responsableVigente(items[3], equipo)).toBeNull();
    expect(responsableVigente(items[0], equipo)).toBe('p1');
  });
});

describe('agruparPorSobre', () => {
  it('goes administrativo, técnico, económico, the earliest expiry first, and leaves empty envelopes out', () => {
    const grupos = agruparPorSobre([
      entregable('e', { sobre: 'economico' }),
      entregable('a2', { sobre: 'administrativo', vencimiento: '2026-12-20' }),
      entregable('a1', { sobre: 'administrativo', vencimiento: '2026-12-19' }),
      entregable('a3', { sobre: 'administrativo', vencimiento: null }),
    ]);
    expect(grupos.map((grupo) => [grupo.sobre, grupo.items.map((item) => item.id)])).toEqual([
      ['administrativo', ['a1', 'a2', 'a3']],
      ['economico', ['e']],
    ]);
  });
});

describe('textoPlazo', () => {
  it('says how far the day is while the item is open', () => {
    expect(textoPlazo({ vencimiento: null, estado: 'pendiente' }, HOY)).toEqual({ text: 'Sin vencimiento', tone: 'none' });
    expect(textoPlazo({ vencimiento: HOY, estado: 'pendiente' }, HOY)).toEqual({ text: 'Vence hoy', tone: 'soon' });
    expect(textoPlazo({ vencimiento: '2026-12-25', estado: 'pendiente' }, HOY)).toEqual({ text: 'Vence en 7 días', tone: 'none' });
    expect(textoPlazo({ vencimiento: '2026-12-15', estado: 'pendiente' }, HOY)).toEqual({ text: 'Venció hace 3 días', tone: 'late' });
  });

  it('says nothing of the deadline once the item is ready or delivered: the row shows only its date', () => {
    expect(textoPlazo({ vencimiento: '2026-12-15', estado: 'listo' }, HOY)).toEqual({ text: '', tone: 'none' });
    expect(textoPlazo({ vencimiento: '2026-12-10', estado: 'entregado' }, HOY)).toEqual({ text: '', tone: 'none' });
    expect(textoPlazo({ vencimiento: '2026-12-25', estado: 'entregado' }, HOY)).toEqual({ text: '', tone: 'none' });
  });
});

describe('changes to the list', () => {
  it('adds, updates and removes, and returns the same state when nothing changes', () => {
    const added = addEntregable(EMPTY_ENTREGABLES, entregable('a'));
    expect(added.items).toHaveLength(1);
    const updated = updateEntregable(added, 'a', { estado: 'listo' });
    expect(updated.items[0].estado).toBe('listo');
    expect(updateEntregable(updated, 'zzz', { estado: 'listo' })).toBe(updated);
    expect(removeEntregable(updated, 'zzz')).toBe(updated);
    expect(removeEntregable(updated, 'a').items).toEqual([]);
  });
});
