import { beforeEach, describe, expect, it } from 'vitest';
import { createLocalStorageGestionStore, readState } from '../gestion/store';
import { migrarEquipos, separarContacto } from './migracion';
import { createLocalStorageEquipoStore } from './store';
import { sincronizarEquipos } from './sincronizar';
import { dir, persona } from './datosPrueba';

let n = 0;
const makeId = () => `dir-${(n += 1)}`;

beforeEach(() => {
  localStorage.clear();
  n = 0;
});

describe('separarContacto', () => {
  it('splits an email, a phone and what is neither', () => {
    expect(separarContacto('ana@empresa.cl')).toEqual({ correo: 'ana@empresa.cl', telefono: '', notas: '' });
    expect(separarContacto('+56 9 1234 5678')).toEqual({ correo: '', telefono: '+56 9 1234 5678', notas: '' });
    expect(separarContacto('ana@empresa.cl / +56 9 1234 5678')).toEqual({ correo: 'ana@empresa.cl', telefono: '+56 9 1234 5678', notas: '' });
    expect(separarContacto('Anexo 204, piso 3')).toEqual({ correo: '', telefono: '', notas: 'Anexo 204, piso 3' });
    expect(separarContacto('')).toEqual({ correo: '', telefono: '', notas: '' });
  });
});

describe('migrarEquipos', () => {
  const proyectos = [
    { projectId: 'p1', equipo: [persona('a', 'Ana Pérez', 'Legal', { contacto: 'ana@x.cl', responsableEstudio: true }), persona('b', 'Beto', 'Estudios', { contacto: 'Anexo 12' })] },
    { projectId: 'p2', equipo: [persona('c', ' ana  perez ', 'Legal', { contacto: '+56 9 1111 2222' })] },
  ];

  it('links every person to the directory and creates the ones that are not there, without losing data', () => {
    const result = migrarEquipos([], proyectos, makeId);

    expect(result.personas.map((item) => item.nombre)).toEqual(['Ana Pérez', 'Beto']);
    expect(result.creadas).toBe(2);
    const ana = result.personas[0];
    // The same person in two projects is one person of the directory, and it keeps both contacts.
    expect(ana).toMatchObject({ correo: 'ana@x.cl', area: 'Legal', tipo: 'planta', activo: true });
    expect(result.personas[1]).toMatchObject({ notas: 'Anexo 12', area: 'Estudios' });
    const [p1, p2] = result.proyectos;
    expect(p1.equipo.map((item) => item.directorioId)).toEqual([ana.id, result.personas[1].id]);
    expect(p2.equipo[0].directorioId).toBe(ana.id);
    // Everything the project had is still there.
    expect(p1.equipo[0]).toMatchObject({ id: 'a', nombre: 'Ana Pérez', area: 'Legal', contacto: 'ana@x.cl', responsableEstudio: true });
    expect(p2.equipo[0]).toMatchObject({ id: 'c', nombre: ' ana  perez ', contacto: '+56 9 1111 2222' });
    // What the directory did not have yet is filled from the second project: the phone.
    expect(ana.telefono).toBe('+56 9 1111 2222');
  });

  it('uses the person of the directory that is already there and does not overwrite what it has', () => {
    const existente = dir('d-ana', 'Ana Pérez', { correo: 'ana.perez@empresa.cl', cargo: 'Abogada' });
    const result = migrarEquipos([existente], proyectos.slice(0, 1), makeId);
    expect(result.personas.find((item) => item.id === 'd-ana')).toMatchObject({ correo: 'ana.perez@empresa.cl', cargo: 'Abogada' });
    expect(result.creadas).toBe(1);
    expect(result.proyectos[0].equipo[0].directorioId).toBe('d-ana');
  });

  it('gives the same result when it runs again: nothing is duplicated', () => {
    const first = migrarEquipos([], proyectos, makeId);
    const second = migrarEquipos(first.personas, first.proyectos, makeId);
    expect(second.cambio).toBe(false);
    expect(second.creadas).toBe(0);
    expect(second.personas).toEqual(first.personas);
    expect(second.proyectos).toEqual(first.proyectos);
  });

  it('relinks a team member whose directory person is gone', () => {
    const result = migrarEquipos([], [{ projectId: 'p', equipo: [persona('a', 'Ana', 'Legal', { directorioId: 'borrada' })] }], makeId);
    expect(result.creadas).toBe(1);
    expect(result.proyectos[0].equipo[0].directorioId).toBe(result.personas[0].id);
  });
});

describe('sincronizarEquipos with what is saved in the browser', () => {
  it('survives a reload: the link is read back from localStorage', () => {
    const gestion = createLocalStorageGestionStore(localStorage);
    const equipo = createLocalStorageEquipoStore(localStorage);
    gestion.set('p1', { fechas: gestion.get('p1').fechas, boletas: [], tareas: [], equipo: [persona('a', 'Ana Pérez', 'Legal', { contacto: 'ana@x.cl' })] });

    sincronizarEquipos(equipo, gestion, ['p1'], { makeId });

    const raw = localStorage.getItem('gw:gestion:p1');
    const reread = readState(raw);
    const guardada = createLocalStorageEquipoStore(localStorage).get();
    expect(guardada.personas).toHaveLength(1);
    expect(reread?.equipo[0].directorioId).toBe(guardada.personas[0].id);
    expect(reread?.equipo[0]).toMatchObject({ id: 'a', nombre: 'Ana Pérez', contacto: 'ana@x.cl' });

    // And a second run on what was saved changes nothing.
    const again = sincronizarEquipos(createLocalStorageEquipoStore(localStorage), createLocalStorageGestionStore(localStorage), ['p1'], { makeId });
    expect(again.cambio).toBe(false);
    expect(createLocalStorageEquipoStore(localStorage).get().personas).toHaveLength(1);
  });

  it('does not write a project that has nothing saved (the sample keeps its relative dates)', () => {
    const gestion = createLocalStorageGestionStore(localStorage, () => ({ fechas: { cierre: '2026-12-30', consultas: null, respuestas: null, visita: null, boleta: { monto: null, vigenciaExigida: null, emision: null, duracion: null } }, boletas: [], tareas: [], equipo: [persona('a', 'Ana', 'Legal')] }));
    const equipo = createLocalStorageEquipoStore(localStorage);
    sincronizarEquipos(equipo, gestion, ['ejemplo'], { makeId });
    expect(localStorage.getItem('gw:gestion:ejemplo')).toBeNull();
    expect(equipo.get().personas.map((item) => item.nombre)).toEqual(['Ana']);
  });
});
