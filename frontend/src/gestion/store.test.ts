import { beforeEach, describe, expect, it } from 'vitest';
import { createLocalStorageGestionStore, readState } from './store';
import { HOY, conTareas, ejemplo, persona, tarea } from './testData';
import { EMPTY_STATE } from './types';

beforeEach(() => localStorage.clear());

describe('createLocalStorageGestionStore', () => {
  it('saves under gw:gestion:<projectId> and reads it back in another store', () => {
    const state = conTareas([tarea('a', { titulo: 'Balance', fecha: '2026-12-30' })], { equipo: [persona('p', 'Ana', 'Legal')] });
    createLocalStorageGestionStore(localStorage).set('p-1', state);

    expect(localStorage.getItem('gw:gestion:p-1')).not.toBeNull();
    expect(localStorage.getItem('gw:gestion:p-2')).toBeNull();
    expect(createLocalStorageGestionStore(localStorage).get('p-1')).toEqual(state);
    expect(createLocalStorageGestionStore(localStorage).get('p-2')).toEqual(EMPTY_STATE);
  });

  it('returns the very same object until something changes, as useSyncExternalStore needs', () => {
    const store = createLocalStorageGestionStore(localStorage);
    expect(store.get('p-1')).toBe(store.get('p-1'));
    store.set('p-1', conTareas([tarea('a')]));
    expect(store.get('p-1')).toBe(store.get('p-1'));
    const seeded = createLocalStorageGestionStore(localStorage, () => ejemplo());
    expect(seeded.get('x')).toBe(seeded.get('x'));
  });

  it('tells its listeners after each change', () => {
    const store = createLocalStorageGestionStore(localStorage);
    let calls = 0;
    const stop = store.subscribe('p-1', () => (calls += 1));
    store.set('p-1', conTareas([tarea('a')]));
    store.set('p-2', conTareas([tarea('a')]));
    expect(calls).toBe(1);
    stop();
    store.set('p-1', EMPTY_STATE);
    expect(calls).toBe(1);
  });

  it('keeps working in memory when the browser refuses to save', () => {
    const full = { ...localStorage, getItem: () => null, setItem: () => { throw new Error('full'); } } as unknown as Storage;
    const store = createLocalStorageGestionStore(full);
    store.set('p-1', conTareas([tarea('a')]));
    expect(store.get('p-1').tareas).toHaveLength(1);
  });

  it('shows the seed to a project with nothing saved, and keeps it once the person changes something', () => {
    const store = createLocalStorageGestionStore(localStorage, (id) => (id === 'con-ejemplo' ? ejemplo() : null));
    expect(store.get('con-ejemplo').tareas).toHaveLength(10);
    expect(store.get('otro')).toEqual(EMPTY_STATE);

    store.set('con-ejemplo', { ...store.get('con-ejemplo'), tareas: [] });
    // The person emptied it: the sample does not come back.
    expect(createLocalStorageGestionStore(localStorage, () => ejemplo()).get('con-ejemplo').tareas).toEqual([]);
  });

  it('the seed does not hide an empty project the person already saved', () => {
    localStorage.setItem('gw:gestion:p-1', JSON.stringify(EMPTY_STATE));
    expect(createLocalStorageGestionStore(localStorage, () => ejemplo()).get('p-1').tareas).toEqual([]);
  });
});

describe('readState', () => {
  it('survives a broken or foreign value', () => {
    expect(readState(null)).toBeNull();
    expect(readState('')).toBeNull();
    expect(readState('{no')).toBeNull();
    expect(readState('42')).toBeNull();
    expect(readState('{}')).toEqual(EMPTY_STATE);
  });

  it('drops what does not fit and puts the rest back to a safe value', () => {
    const state = readState(
      JSON.stringify({
        fechas: { cierre: '2026-12-30', consultas: 'mañana', boleta: { monto: -5, vigenciaExigida: 60, emision: '2026-02-31', duracion: 'x' } },
        equipo: [{ id: 'p', nombre: 'Ana', area: 'Legal' }, { id: 'q', nombre: '  ' }, 7],
        tareas: [
          { id: 'a', titulo: 'Con datos malos', sobre: 'Otro', estado: 'volando', fecha: 'pronto', clave: 'nada', estadoDesde: 'x' },
          { id: 'b', titulo: 'Entregada sin documento', estado: 'entregada', entregado: ' ' },
          { titulo: 'Sin id' },
        ],
      }),
    );
    expect(state?.fechas).toEqual({ cierre: '2026-12-30', consultas: null, respuestas: null, visita: null });
    // The boleta of the old key dates keeps what is valid, as the first boleta of the list.
    expect(state?.boletas).toMatchObject([{ monto: null, vigenciaExigida: 60, emision: null, duracion: null }]);
    expect(state?.equipo.map((p) => p.id)).toEqual(['p']);
    expect(state?.tareas).toHaveLength(2);
    expect(state?.tareas[0]).toMatchObject({ sobre: 'Interno', estado: 'pendiente', fecha: null, clave: null, propuesta: false });
    // A delivered task cannot exist without its document: it does not lie.
    expect(state?.tareas[1].estado).toBe('en-curso');
  });

  it('keeps a good state as it was', () => {
    const state = ejemplo();
    expect(readState(JSON.stringify(state))).toEqual(state);
    expect(HOY).toBe('2026-12-18');
  });
});
