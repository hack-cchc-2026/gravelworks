// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { addDays } from './dates';
import { HOY, conTareas, persona, tarea } from './testData';
import { agruparPorSobre, cargaPorPersona, filtrar, SIN_RESPONSABLE } from './vistas';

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
