// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { tarea } from '../gestion/testData';
import { ESTADOS } from '../gestion/types';
import { COLUMNAS, columnasKanban, estadoVecino } from './kanban';

describe('columnasKanban', () => {
  it('has a column for every state of Gestión, so no task is left out', () => {
    expect([...COLUMNAS].sort()).toEqual([...ESTADOS].sort());
  });

  it('puts each task in the column of its state, the earliest date first', () => {
    const columnas = columnasKanban([
      tarea('a', { estado: 'en-curso', fecha: '2026-12-20' }),
      tarea('b', { estado: 'en-curso', fecha: '2026-12-18' }),
      tarea('c', { estado: 'acuso' }),
      tarea('d', { estado: 'entregada', entregado: 'x' }),
    ]);
    expect(columnas.find((c) => c.estado === 'en-curso')?.tareas.map((t) => t.id)).toEqual(['b', 'a']);
    expect(columnas.find((c) => c.estado === 'acuso')?.tareas.map((t) => t.id)).toEqual(['c']);
    expect(columnas.reduce((total, c) => total + c.tareas.length, 0)).toBe(4);
    expect(columnas.map((c) => c.label)).toEqual(['Pendiente', 'Solicitada', 'Acusó recibo', 'En curso', 'Bloqueada', 'Entregada']);
  });
});

describe('estadoVecino', () => {
  it('goes one column left or right and stops at the edges', () => {
    expect(estadoVecino('pendiente', -1)).toBeNull();
    expect(estadoVecino('pendiente', 1)).toBe('solicitada');
    expect(estadoVecino('en-curso', -1)).toBe('acuso');
    expect(estadoVecino('entregada', 1)).toBeNull();
    expect(estadoVecino('bloqueada', 1)).toBe('entregada');
  });
});
