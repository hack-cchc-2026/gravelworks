// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { GestionData, GestionTarea } from '../resumen/sources/gestion';
import { buildTeam, personKey } from './team';

const TODAY = '2026-12-19';

const tarea = (id: string, responsableId: string | null, fecha: string | null, estado = 'pendiente'): GestionTarea => ({ id, titulo: `Tarea ${id}`, area: 'Estudios', responsableId, fecha, estado, entregado: '' });

const gestion = (equipo: { id: string; nombre: string }[], tareas: GestionTarea[]): GestionData => ({
  fechas: { cierre: null, consultas: null, respuestas: null, visita: null, boletaVence: null },
  equipo: equipo.map((persona) => ({ ...persona, area: 'Estudios' })),
  tareas,
  boletas: [],
});

describe('personKey', () => {
  it('is the same for the same name written with another case, accents or spaces', () => {
    expect(personKey('  María  Pérez ')).toBe(personKey('maria perez'));
  });
});

describe('buildTeam', () => {
  const sources = [
    { projectId: 'p1', projectName: 'Sede', gestion: gestion([{ id: 'a', nombre: 'Ana Rojas' }, { id: 'b', nombre: 'Luis Soto' }], [tarea('1', 'a', '2026-12-10'), tarea('2', 'a', '2026-12-25'), tarea('3', 'b', null), tarea('4', null, '2026-12-20')]) },
    { projectId: 'p2', projectName: 'Liceo', gestion: gestion([{ id: 'z', nombre: 'ana rojas' }], [tarea('5', 'z', '2026-12-18', 'acuso'), tarea('6', 'z', '2026-12-30', 'entregada')]) },
  ];

  it('groups the same person of two projects, with the late ones counted and the nearest first', () => {
    const { people } = buildTeam(sources, TODAY);
    const ana = people.find((person) => person.key === personKey('Ana Rojas'));
    expect(ana?.tasks.map((task) => task.tarea.id)).toEqual(['1', '5', '2']);
    expect(ana?.overdue).toBe(2);
    expect(ana?.delivered).toBe(1);
    expect(ana?.tasks.map((task) => task.projectName)).toEqual(['Sede', 'Liceo', 'Sede']);
  });

  it('counts «acusó recibo» as open and leaves the delivered one out of the open tasks', () => {
    const ana = buildTeam(sources, TODAY).people.find((person) => person.key === personKey('Ana Rojas'));
    expect(ana?.tasks.some((task) => task.tarea.estado === 'acuso')).toBe(true);
    expect(ana?.tasks.some((task) => task.tarea.estado === 'entregada')).toBe(false);
  });

  it('puts the tasks of nobody apart, and lists a person without tasks', () => {
    const team = buildTeam([{ projectId: 'p1', projectName: 'Sede', gestion: gestion([{ id: 'a', nombre: 'Ana Rojas' }], [tarea('1', null, '2026-12-20')]) }], TODAY);
    expect(team.unassigned.map((task) => task.tarea.id)).toEqual(['1']);
    expect(team.people.map((person) => [person.name, person.tasks.length])).toEqual([['Ana Rojas', 0]]);
  });

  it('puts first who has more late tasks', () => {
    const { people } = buildTeam(sources, TODAY);
    expect(people.map((person) => person.name)[0]).toBe('Ana Rojas');
  });
});
