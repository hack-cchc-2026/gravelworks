import { describe, expect, it } from 'vitest';
import { addDays } from './dates';
import { HOY, conTareas, ejemplo, persona, tarea } from './testData';
import { boleta } from '../boleta/testData';
import { EMPTY_STATE } from './types';
import { agruparPorSobre, armarCronograma, cargaPorPersona, filtrar, SIN_RESPONSABLE } from './vistas';

describe('lista', () => {
  const tareas = [
    tarea('a', { sobre: 'Económico', area: 'Estudios', responsableId: 'p1', fecha: '2026-12-30' }),
    tarea('b', { sobre: 'Administrativo', area: 'Legal', responsableId: 'p2', fecha: '2026-12-25' }),
    tarea('c', { sobre: 'Administrativo', area: 'Legal', responsableId: null, fecha: null }),
    tarea('d', { sobre: 'Administrativo', area: 'Estudios', responsableId: 'p1', fecha: '2026-12-20' }),
  ];

  it('groups by envelope in the usual order, the earliest date first and the ones without date last', () => {
    const grupos = agruparPorSobre(tareas);
    expect(grupos.map((g) => g.sobre)).toEqual(['Administrativo', 'Económico']);
    expect(grupos[0].tareas.map((t) => t.id)).toEqual(['d', 'b', 'c']);
  });

  it('filters by area, by responsable and by nobody', () => {
    expect(filtrar(tareas, { area: 'Legal', responsable: '' }).map((t) => t.id)).toEqual(['b', 'c']);
    expect(filtrar(tareas, { area: '', responsable: 'p1' }).map((t) => t.id)).toEqual(['a', 'd']);
    expect(filtrar(tareas, { area: 'Legal', responsable: 'p2' }).map((t) => t.id)).toEqual(['b']);
    expect(filtrar(tareas, { area: '', responsable: SIN_RESPONSABLE }).map((t) => t.id)).toEqual(['c']);
    expect(filtrar(tareas, { area: '', responsable: '' })).toHaveLength(4);
  });
});

describe('cargaPorPersona', () => {
  it('counts the tasks, the delivered, the late and the ones about to expire of each person', () => {
    const state = conTareas(
      [
        tarea('a', { responsableId: 'p1', fecha: addDays(HOY, -2) }),
        tarea('b', { responsableId: 'p1', fecha: addDays(HOY, 3) }),
        tarea('c', { responsableId: 'p1', fecha: addDays(HOY, 4) }),
        tarea('d', { responsableId: 'p1', fecha: addDays(HOY, -9), estado: 'entregada', entregado: 'x.pdf' }),
        tarea('e', { responsableId: 'p1', estado: 'acuso', fecha: addDays(HOY, -1) }),
        tarea('f', { responsableId: null }),
      ],
      { equipo: [persona('p1', 'Ana', 'Estudios'), persona('p2', 'Beto', 'Legal')] },
    );
    const [ana, beto, nadie] = cargaPorPersona(state, HOY);
    expect(ana).toMatchObject({ total: 5, entregadas: 1, abiertas: 4, vencidas: 2, porVencer: 1 });
    // Open ones, the earliest first: acknowledging receipt did not deliver.
    expect(ana.pendientes.map((t) => t.id)).toEqual(['a', 'e', 'b', 'c']);
    expect(beto).toMatchObject({ total: 0, vencidas: 0, pendientes: [] });
    expect(nadie.persona).toBeNull();
    expect(nadie.total).toBe(1);
  });

  it('shows the tasks of a person who was removed under «sin responsable»', () => {
    const [sinResponsable] = cargaPorPersona(conTareas([tarea('a', { responsableId: 'fantasma' })]), HOY);
    expect(sinResponsable.persona).toBeNull();
    expect(sinResponsable.total).toBe(1);
  });
});

describe('armarCronograma', () => {
  const state = conTareas(
    [
      tarea('a', { fecha: addDays(HOY, 5) }),
      tarea('b', { fecha: addDays(HOY, -2) }),
      tarea('c', { fecha: addDays(HOY, 3), estado: 'entregada', entregado: 'x' }),
      tarea('sin'),
    ],
    {
      fechas: { cierre: addDays(HOY, 10), consultas: addDays(HOY, 2), respuestas: null, visita: null },
      boletas: [boleta('b', { emision: addDays(HOY, 6) })],
    },
  );
  const crono = armarCronograma(state, HOY);

  it('spans from the earliest date to the cierre, with a column per day after the labels', () => {
    expect(crono.inicio).toBe(addDays(HOY, -2));
    expect(crono.fin).toBe(addDays(HOY, 10));
    expect(crono.dias).toBe(13);
    expect(crono.filas).toBe(4); // the header and three tasks with a date
  });

  it('puts today and the key dates as vertical lines, in order', () => {
    expect(crono.lineas.map((l) => [l.id, l.col])).toEqual([
      ['hoy', 4],
      ['consultas', 6],
      ['emision', 10],
      ['cierre', 14],
    ]);
  });

  it('places a mark per task with a date, the earliest first, and a bar between it and today', () => {
    expect(crono.marcas.map((m) => [m.tarea.id, m.row, m.col])).toEqual([['b', 2, 2], ['c', 3, 7], ['a', 4, 9]]);
    const late = crono.marcas[0];
    expect(late).toMatchObject({ desde: 2, hasta: 4, atrasada: true });
    // A delivered task is never late.
    expect(crono.marcas[1].atrasada).toBe(false);
    expect(crono.sinFecha.map((t) => t.id)).toEqual(['sin']);
  });

  it('works with no dates at all, and with only today', () => {
    const empty = armarCronograma(EMPTY_STATE, HOY);
    expect(empty).toMatchObject({ dias: 1, filas: 1, marcas: [], sinFecha: [] });
    expect(empty.lineas.map((l) => l.id)).toEqual(['hoy']);
  });

  it('keeps the labels of the header few when the span is long', () => {
    const long = armarCronograma(conTareas([tarea('a', { fecha: addDays(HOY, 100) })]), HOY);
    expect(long.ticks.length).toBeLessThan(10);
    expect(long.ticks[0].label).toBe('18-12');
    const short = armarCronograma(conTareas([tarea('a', { fecha: addDays(HOY, 5) })]), HOY);
    expect(short.ticks).toHaveLength(6);
  });

  it('the sample is not empty on the line of time', () => {
    const sample = armarCronograma(ejemplo(), HOY);
    expect(sample.marcas.length).toBe(10);
    expect(sample.lineas.map((l) => l.id)).toEqual(['hoy', 'visita', 'consultas', 'respuestas', 'emision', 'cierre']);
  });
});
