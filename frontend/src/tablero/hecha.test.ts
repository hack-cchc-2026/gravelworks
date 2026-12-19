import { describe, expect, it } from 'vitest';
import { setEstado } from '../gestion/model';
import { tarea } from '../gestion/testData';
import { EMPTY_STATE } from '../gestion/types';
import { marcarHecha, reabrirTarea } from './hecha';
import { HOY } from './testData';

const state = (...tareas: ReturnType<typeof tarea>[]) => ({ ...EMPTY_STATE, tareas });

describe('marcarHecha', () => {
  it('does not skip the document rule of Gestión: a task without one asks for it and nothing changes', () => {
    const inicial = state(tarea('a', { estado: 'en-curso' }));
    expect(marcarHecha(inicial, 'a', HOY)).toEqual({ kind: 'necesita-documento' });
    expect(marcarHecha(inicial, 'a', HOY, '   ')).toEqual({ kind: 'necesita-documento' });
    expect(inicial.tareas[0].estado).toBe('en-curso');
  });

  it('delivers with the document given, and Gestión keeps it', () => {
    const result = marcarHecha(state(tarea('a', { estado: 'en-curso' })), 'a', HOY, ' balance.pdf ');
    expect(result.kind).toBe('ok');
    if (result.kind !== 'ok') return;
    expect(result.state.tareas[0]).toMatchObject({ estado: 'entregada', entregado: 'balance.pdf', estadoDesde: HOY });
  });

  it('a task that already has its document is delivered without asking again', () => {
    const result = marcarHecha(state(tarea('a', { estado: 'en-curso', entregado: 'enlace.pdf' })), 'a', HOY);
    expect(result.kind).toBe('ok');
  });

  it('does nothing for a task that is delivered or does not exist', () => {
    expect(marcarHecha(state(tarea('a', { estado: 'entregada', entregado: 'x' })), 'a', HOY)).toEqual({ kind: 'sin-cambio' });
    expect(marcarHecha(state(), 'zzz', HOY, 'x')).toEqual({ kind: 'sin-cambio' });
  });
});

describe('reabrirTarea', () => {
  it('takes a delivered task back to «en curso», or to the state it had', () => {
    const entregada = setEstado(state(tarea('a', { estado: 'pendiente' })), 'a', 'entregada', HOY, 'x.pdf');
    expect(reabrirTarea(entregada, 'a', HOY).tareas[0].estado).toBe('en-curso');
    expect(reabrirTarea(entregada, 'a', HOY, 'pendiente').tareas[0].estado).toBe('pendiente');
  });

  it('leaves a task that is not delivered as it is', () => {
    const inicial = state(tarea('a', { estado: 'bloqueada' }));
    expect(reabrirTarea(inicial, 'a', HOY)).toBe(inicial);
  });
});
