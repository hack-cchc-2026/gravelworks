import { describe, expect, it } from 'vitest';
import {
  aceptarTarea,
  aceptarTodas,
  addPersona,
  addTarea,
  areasEnUso,
  patchTarea,
  removePersona,
  removeTarea,
  responsableDelEstudio,
  setEstado,
  updatePersona,
  updateTarea,
} from './model';
import { HOY, conTareas, persona, tarea } from './testData';
import { AREAS, EMPTY_STATE } from './types';

const AYER = '2026-12-17';

describe('tasks', () => {
  it('refuses «Entregada» without the document or link, even if it is only a name', () => {
    const t = tarea('a');
    expect(patchTarea(t, { estado: 'entregada' }, HOY)).toEqual({ ok: false, error: 'Escribe el documento o el enlace que entregaron.' });
    expect(patchTarea(t, { estado: 'entregada', entregado: '   ' }, HOY).ok).toBe(false);
    const ok = patchTarea(t, { estado: 'entregada', entregado: 'balance.pdf' }, HOY);
    expect(ok).toMatchObject({ ok: true, tarea: { estado: 'entregada', entregado: 'balance.pdf' } });
  });

  it('enforces it on the state change too, not only in the form', () => {
    const state = conTareas([tarea('a', { estado: 'en-curso' })]);
    expect(setEstado(state, 'a', 'entregada', HOY)).toBe(state);
    expect(setEstado(state, 'a', 'entregada', HOY, '  ')).toBe(state);
    expect(setEstado(state, 'a', 'entregada', HOY, ' balance.pdf ').tareas[0]).toMatchObject({ estado: 'entregada', entregado: 'balance.pdf' });
  });

  it('acknowledging receipt is a state of its own: it does not deliver and does not need a document', () => {
    const next = setEstado(conTareas([tarea('a', { estado: 'solicitada', estadoDesde: AYER })]), 'a', 'acuso', HOY);
    expect(next.tareas[0]).toMatchObject({ estado: 'acuso', entregado: '', estadoDesde: HOY });
  });

  it('counts the days of a state from the day it changed, and only when it changes', () => {
    const state = conTareas([tarea('a', { estado: 'acuso', estadoDesde: AYER })]);
    expect(updateTarea(state, 'a', { nota: 'Llamar' }, HOY).tareas[0].estadoDesde).toBe(AYER);
    expect(updateTarea(state, 'a', { estado: 'en-curso' }, HOY).tareas[0].estadoDesde).toBe(HOY);
    expect(setEstado(state, 'a', 'acuso', HOY)).toBe(state);
  });

  it('needs a title', () => {
    expect(patchTarea(tarea('a'), { titulo: '  ' }, HOY).ok).toBe(false);
  });

  it('adds, edits and removes', () => {
    let state = addTarea(EMPTY_STATE, tarea('a'));
    state = updateTarea(state, 'a', { titulo: 'Nuevo título' }, HOY);
    expect(state.tareas[0].titulo).toBe('Nuevo título');
    expect(updateTarea(state, 'nada', { titulo: 'x' }, HOY)).toBe(state);
    expect(removeTarea(state, 'a').tareas).toEqual([]);
    expect(removeTarea(state, 'nada')).toBe(state);
  });

  it('a proposed task becomes a normal one when it is accepted, edited or changed of state', () => {
    const state = conTareas([tarea('a', { propuesta: true }), tarea('b', { propuesta: true }), tarea('c', { propuesta: true })]);
    expect(aceptarTarea(state, 'a').tareas.map((t) => t.propuesta)).toEqual([false, true, true]);
    expect(updateTarea(state, 'b', { fecha: '2026-12-30' }, HOY).tareas[1].propuesta).toBe(false);
    expect(setEstado(state, 'c', 'en-curso', HOY).tareas[2].propuesta).toBe(false);
    expect(aceptarTodas(state).tareas.every((t) => !t.propuesta)).toBe(true);
    expect(aceptarTodas(aceptarTodas(state))).toEqual(aceptarTodas(state));
    const clean = conTareas([tarea('a')]);
    expect(aceptarTodas(clean)).toBe(clean);
  });
});

describe('team', () => {
  it('has only one person who studies the tender', () => {
    let state = addPersona(EMPTY_STATE, persona('a', 'Ana', 'Estudios', { responsableEstudio: true }));
    state = addPersona(state, persona('b', 'Beto', 'Legal', { responsableEstudio: true }));
    expect(state.equipo.map((p) => p.responsableEstudio)).toEqual([false, true]);
    state = updatePersona(state, 'a', { responsableEstudio: true });
    expect(responsableDelEstudio(state.equipo)?.id).toBe('a');
    expect(state.equipo.filter((p) => p.responsableEstudio)).toHaveLength(1);
    expect(updatePersona(state, 'nada', { nombre: 'x' })).toBe(state);
  });

  it('removing a person keeps their tasks, without responsable', () => {
    const state = conTareas([tarea('a', { responsableId: 'p' }), tarea('b', { responsableId: 'q' })], { equipo: [persona('p', 'Ana', 'Estudios'), persona('q', 'Beto', 'Legal')] });
    const next = removePersona(state, 'p');
    expect(next.equipo.map((p) => p.id)).toEqual(['q']);
    expect(next.tareas.map((t) => t.responsableId)).toEqual([null, 'q']);
    expect(removePersona(state, 'nada')).toBe(state);
  });

  it('lists the areas in use: the fixed ones, then the ones people wrote', () => {
    const state = conTareas([tarea('a', { area: 'Topografía' })], { equipo: [persona('p', 'Ana', 'Estudios'), persona('q', 'Beto', 'Prevención ')] });
    expect(areasEnUso(state, AREAS)).toEqual([...AREAS, 'Prevención', 'Topografía']);
  });
});
