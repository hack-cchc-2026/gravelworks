// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { agruparTareas, cifrasDe, cierreProximo, diaDeSemana, domingoDe, filtrarPorEstado, filtrarTareas, grupoDe, lunesDe, personasDe, tareasDe } from './tareas';
import { SIN_RESPONSABLE, type Filtro } from './types';
import { HOY, snapshotDePrueba } from './testData';

const filtro = (extra: Partial<Filtro> = {}): Filtro => ({ mias: false, projectId: '', persona: '', estado: 'abiertas', ...extra });

describe('the week', () => {
  it('starts on Monday and ends on Sunday', () => {
    expect(diaDeSemana('2026-12-14')).toBe(0);
    expect(diaDeSemana('2026-12-19')).toBe(5);
    expect(diaDeSemana('2026-12-20')).toBe(6);
    expect(lunesDe('2026-12-19')).toBe('2026-12-14');
    expect(domingoDe('2026-12-14')).toBe('2026-12-20');
    expect(domingoDe('2026-12-20')).toBe('2026-12-20');
  });
});

describe('grupoDe', () => {
  it('places a date relative to a Wednesday', () => {
    expect(grupoDe('2026-12-15', HOY)).toBe('vencidas');
    expect(grupoDe(HOY, HOY)).toBe('hoy');
    expect(grupoDe('2026-12-17', HOY)).toBe('semana');
    expect(grupoDe('2026-12-20', HOY)).toBe('semana');
    expect(grupoDe('2026-12-21', HOY)).toBe('adelante');
    expect(grupoDe(null, HOY)).toBe('sin-fecha');
  });

  it('on a Saturday the week is only Sunday', () => {
    expect(grupoDe('2026-12-20', '2026-12-19')).toBe('semana');
    expect(grupoDe('2026-12-21', '2026-12-19')).toBe('adelante');
  });

  it('on a Sunday nothing is left in the week', () => {
    expect(grupoDe('2026-12-21', '2026-12-20')).toBe('adelante');
  });

  it('does not move at the end of the year', () => {
    expect(grupoDe('2027-01-03', '2026-12-30')).toBe('semana');
    expect(grupoDe('2027-01-04', '2026-12-30')).toBe('adelante');
  });
});

describe('agruparTareas', () => {
  it('groups in order and leaves out empty groups', () => {
    const grupos = agruparTareas(tareasDe([snapshotDePrueba()]), HOY);
    expect(grupos.map((grupo) => grupo.id)).toEqual(['vencidas', 'hoy', 'semana', 'adelante', 'sin-fecha', 'hechas']);
    expect(grupos.find((grupo) => grupo.id === 'semana')?.tasks.map((task) => task.tarea.id)).toEqual(['t-semana', 't-domingo']);
    expect(agruparTareas(tareasDe([snapshotDePrueba()]).filter((task) => task.tarea.id === 't-hoy'), HOY).map((grupo) => grupo.id)).toEqual(['hoy']);
  });

  it('puts a delivered task in its own group, never in Vencidas', () => {
    const grupos = agruparTareas(tareasDe([snapshotDePrueba()]), HOY);
    expect(grupos.find((grupo) => grupo.id === 'vencidas')?.tasks.map((task) => task.tarea.id)).toEqual(['t-vencida']);
    expect(grupos.find((grupo) => grupo.id === 'hechas')?.tasks.map((task) => task.tarea.id)).toEqual(['t-entregada']);
  });

  it('sorts a group by date, then by project', () => {
    const a = snapshotDePrueba('a', 'Zeta');
    const b = snapshotDePrueba('b', 'Alfa');
    const grupo = agruparTareas(tareasDe([a, b]), HOY).find((item) => item.id === 'hoy');
    expect(grupo?.tasks.map((task) => task.projectName)).toEqual(['Alfa', 'Zeta']);
  });

  it('is empty without tasks', () => {
    expect(agruparTareas([], HOY)).toEqual([]);
  });
});

describe('tareasDe', () => {
  it('writes who is in charge as a name and keeps ids apart between projects', () => {
    const tasks = tareasDe([snapshotDePrueba('a'), snapshotDePrueba('b')]);
    expect(tasks).toHaveLength(14);
    expect(new Set(tasks.map((task) => task.key)).size).toBe(14);
    expect(tasks.find((task) => task.key === 'a:t-vencida')?.responsable).toBe('Ana Rojas');
    expect(tasks.find((task) => task.key === 'a:t-domingo')?.responsable).toBeNull();
  });
});

describe('filters', () => {
  const tasks = tareasDe([snapshotDePrueba('a', 'Alfa'), snapshotDePrueba('b', 'Beta')]);

  it('«Mías» keeps only the tasks of the person who is me, whatever the case or the accents', () => {
    const mias = filtrarTareas(tasks, filtro({ mias: true }), 'ANA  rojas');
    expect(mias.length).toBeGreaterThan(0);
    expect(mias.every((task) => task.responsable === 'Ana Rojas')).toBe(true);
    expect(mias.some((task) => task.projectId === 'a') && mias.some((task) => task.projectId === 'b')).toBe(true);
  });

  it('«Mías» without a chosen person shows nothing, not everything', () => {
    expect(filtrarTareas(tasks, filtro({ mias: true }), null)).toEqual([]);
  });

  it('«Todas» ignores who I am', () => {
    expect(filtrarTareas(tasks, filtro(), 'Ana Rojas')).toHaveLength(tasks.length);
  });

  it('filters by project and by person, and finds the tasks nobody has', () => {
    expect(filtrarTareas(tasks, filtro({ projectId: 'b' }), null).every((task) => task.projectId === 'b')).toBe(true);
    expect(filtrarTareas(tasks, filtro({ persona: 'luis soto' }), null).map((task) => task.responsable)).toEqual(['Luis Soto', 'Luis Soto', 'Luis Soto', 'Luis Soto']);
    expect(filtrarTareas(tasks, filtro({ persona: SIN_RESPONSABLE }), null).map((task) => task.tarea.id)).toEqual(['t-domingo', 't-domingo']);
  });

  it('filters by state: the open ones, all, or one', () => {
    expect(filtrarPorEstado(tasks, 'abiertas').some((task) => task.tarea.estado === 'entregada')).toBe(false);
    expect(filtrarPorEstado(tasks, 'todas')).toHaveLength(tasks.length);
    expect(filtrarPorEstado(tasks, 'en-curso').map((task) => task.tarea.id)).toEqual(['t-vencida', 't-vencida']);
  });
});

describe('cifrasDe', () => {
  it('counts what is open, and the cierres of the next 14 days', () => {
    const snapshots = [snapshotDePrueba('a'), snapshotDePrueba('b')];
    const cifras = cifrasDe(tareasDe(snapshots), snapshots, HOY);
    expect(cifras).toEqual({ vencidas: 2, hoy: 2, semana: 4, cierres: 2 });
  });

  it('a delivered task is not late', () => {
    const snapshot = snapshotDePrueba();
    expect(cifrasDe(tareasDe([snapshot]), [snapshot], HOY).vencidas).toBe(1);
  });

  it('a cierre counts from today to 14 days ahead, both included', () => {
    expect(cierreProximo('2026-12-16', HOY)).toBe(true);
    expect(cierreProximo('2026-12-30', HOY)).toBe(true);
    expect(cierreProximo('2026-12-31', HOY)).toBe(false);
    expect(cierreProximo('2026-12-15', HOY)).toBe(false);
    expect(cierreProximo(null, HOY)).toBe(false);
  });
});

describe('personasDe', () => {
  it('lists each name once across projects', () => {
    expect(personasDe([snapshotDePrueba('a'), snapshotDePrueba('b')]).map((persona) => persona.nombre)).toEqual(['Ana Rojas', 'Luis Soto']);
  });
});
