import { describe, expect, it } from 'vitest';
import type { Project } from '../api/types';
import { SIN_AREAS } from './areas';
import type { Cartera, Estado } from '../cartera/store';
import { addDays } from '../gestion/dates';
import { HOY } from '../gestion/testData';
import { buildFilas, cierreDe, cierreTexto, cifras, diasAlCierre, filtrar, formatAvance, ordenar, SIN_FILTROS, totalDe, type FilaEstudio, type Fuentes } from './estudios';
import { createLocalStorageEstudioStore, EMPTY_ESTUDIO, readEstudio, type Estudio } from './store';

const fila = (patch: Partial<FilaEstudio> & { nombre: string }): FilaEstudio => ({
  projectId: patch.nombre,
  ejemplo: false,
  tipo: 'sin-definir',
  mandante: '',
  estado: 'estudio',
  cierre: null,
  dias: null,
  total: null,
  porArea: SIN_AREAS,
  ...patch,
});
const con = (nombre: string, dias: number | null, patch: Partial<FilaEstudio> = {}) => fila({ nombre, dias, cierre: dias === null ? null : addDays(HOY, dias), ...patch });

describe('type of a study', () => {
  it('is «Sin definir» until someone chooses one', () => {
    expect(EMPTY_ESTUDIO.tipo).toBe('sin-definir');
    expect(createLocalStorageEstudioStore(null).get('p1').tipo).toBe('sin-definir');
    expect(readEstudio('{"tipo":"cualquiera"}')?.tipo).toBe('sin-definir');
  });

  it('keeps the type, the mandante and the permit file that were saved', () => {
    const saved: Estudio = { ...EMPTY_ESTUDIO, tipo: 'permiso-edificacion', mandante: ' Ana ', dom: 'DOM', numeroIngreso: '12', fechaIngreso: '2026-12-01', hechos: ['cip'] };
    const read = readEstudio(JSON.stringify(saved));
    expect(read).toMatchObject({ tipo: 'permiso-edificacion', mandante: 'Ana', dom: 'DOM', numeroIngreso: '12', fechaIngreso: '2026-12-01', hechos: ['cip'] });
  });
});

describe('days to the cierre', () => {
  it('counts forward, is zero today and negative once it passed', () => {
    expect(diasAlCierre(addDays(HOY, 9), HOY)).toBe(9);
    expect(diasAlCierre(HOY, HOY)).toBe(0);
    expect(diasAlCierre(addDays(HOY, -2), HOY)).toBe(-2);
    expect(diasAlCierre(null, HOY)).toBeNull();
  });

  it('is written with the date and the days, and only the date once the study was decided', () => {
    expect(cierreTexto({ cierre: addDays(HOY, 9), dias: 9, estado: 'estudio' }, HOY)).toMatch(/· en 9 días$/);
    expect(cierreTexto({ cierre: addDays(HOY, -3), dias: -3, estado: 'enviada' }, HOY)).toMatch(/· hace 3 días$/);
    expect(cierreTexto({ cierre: addDays(HOY, 9), dias: 9, estado: 'perdida' }, HOY)).not.toContain('·');
    expect(cierreTexto({ cierre: null, dias: null, estado: 'estudio' }, HOY)).toBe('Sin fecha');
  });

  it('for a tender is the one of Gestión when it has one; for the rest, the one saved', () => {
    expect(cierreDe({ tipo: 'licitacion-privada', cierre: '2026-01-01' }, '2026-02-02')).toBe('2026-02-02');
    expect(cierreDe({ tipo: 'licitacion-publica', cierre: '2026-01-01' }, null)).toBe('2026-01-01');
    expect(cierreDe({ tipo: 'permiso-edificacion', cierre: '2026-01-01' }, '2026-02-02')).toBe('2026-01-01');
  });
});

describe('progress', () => {
  it('says «Sin iniciar» and never «0 %»', () => {
    expect(formatAvance(null)).toBe('Sin iniciar');
    expect(formatAvance(0)).toBe('Sin iniciar');
    expect(formatAvance(42.4)).toBe('42 %');
  });

  it('is measured by the documents for a permit and by the progress of the areas for the rest', () => {
    const avance = { total: 70, porArea: SIN_AREAS };
    expect(totalDe({ ...EMPTY_ESTUDIO, tipo: 'licitacion-publica' }, avance)).toBe(70);
    expect(totalDe({ ...EMPTY_ESTUDIO, tipo: 'permiso-edificacion', hechos: ['solicitud', 'cip'] }, avance)).toBe(18);
    expect(totalDe({ ...EMPTY_ESTUDIO, tipo: 'permiso-edificacion', documentos: [] }, avance)).toBeNull();
  });
});

describe('filters and order', () => {
  const filas = [
    con('c', 20, { tipo: 'licitacion-publica', estado: 'enviada' }),
    con('a', 3, { tipo: 'permiso-edificacion' }),
    con('sin', null),
    con('pasado', -5, { tipo: 'licitacion-publica', estado: 'perdida' }),
    con('pasado-cerca', -1),
    con('b', 3, { tipo: 'licitacion-publica' }),
  ];

  it('orders by the nearest cierre: first the ones to come, then the ones that passed, last the ones with no date', () => {
    expect(ordenar(filas).map((f) => f.nombre)).toEqual(['a', 'b', 'c', 'pasado-cerca', 'pasado', 'sin']);
  });

  it('filters by type and by state, together', () => {
    expect(filtrar(filas, { ...SIN_FILTROS, tipo: 'licitacion-publica' }).map((f) => f.nombre)).toEqual(['c', 'pasado', 'b']);
    expect(filtrar(filas, { ...SIN_FILTROS, estado: 'perdida' }).map((f) => f.nombre)).toEqual(['pasado']);
    expect(filtrar(filas, { tipo: 'licitacion-publica', estado: 'enviada' }).map((f) => f.nombre)).toEqual(['c']);
    expect(filtrar(filas, { ...SIN_FILTROS, tipo: 'sin-definir' }).map((f) => f.nombre)).toEqual(['sin', 'pasado-cerca']);
    expect(filtrar(filas, SIN_FILTROS)).toHaveLength(6);
  });
});

describe('the row of numbers', () => {
  it('counts what is being studied, what closes in 14 days, open permits and what was won this year', () => {
    const year = HOY.slice(0, 4);
    const filas = [
      con('en estudio', 15),
      con('cierra', 14),
      con('hoy', 0, { estado: 'enviada' }),
      con('pasó', -1),
      con('permiso', 5, { tipo: 'permiso-edificacion', estado: 'enviada' }),
      con('anteproyecto', null, { tipo: 'anteproyecto' }),
      con('permiso perdido', 4, { tipo: 'recepcion-final', estado: 'perdida' }),
      fila({ nombre: 'ganada', estado: 'adjudicada', cierre: `${year}-01-05`, tipo: 'licitacion-publica' }),
      fila({ nombre: 'ganada antes', estado: 'adjudicada', cierre: `${Number(year) - 1}-12-30` }),
      fila({ nombre: 'ganada sin fecha', estado: 'adjudicada' }),
      con('desistida', 3, { estado: 'desistida' }),
    ];
    expect(cifras(filas, HOY)).toEqual({ enCurso: 4, cierres: 3, permisosEnTramite: 2, adjudicadasEnElAnio: 1 });
  });

  it('is all zeros with no studies, never missing', () => {
    expect(cifras([], HOY)).toEqual({ enCurso: 0, cierres: 0, permisosEnTramite: 0, adjudicadasEnElAnio: 0 });
  });
});

describe('the rows', () => {
  it('join the project, its study, its state and its progress, with «Sin definir» by default', () => {
    const projects: Project[] = [
      { id: 'p1', name: 'Uno', created_at: '2026-12-01T00:00:00Z' },
      { id: 'p2', name: 'Dos', created_at: '2026-12-01T00:00:00Z' },
    ];
    const cartera: Cartera = { projects: { p2: { estado: 'adjudicada' as Estado } }, me: null };
    const fuentes: Fuentes = {
      estudioOf: (id) => (id === 'p2' ? { ...EMPTY_ESTUDIO, tipo: 'licitacion-publica', mandante: 'M' } : EMPTY_ESTUDIO),
      cierreGestionOf: (id) => (id === 'p2' ? addDays(HOY, 7) : null),
      avanceOf: () => ({ total: 30, porArea: SIN_AREAS }),
      esEjemplo: () => false,
    };
    const [uno, dos] = buildFilas(projects, cartera, HOY, fuentes);
    expect(uno).toMatchObject({ tipo: 'sin-definir', estado: 'estudio', cierre: null, dias: null, total: 30 });
    expect(dos).toMatchObject({ tipo: 'licitacion-publica', mandante: 'M', estado: 'adjudicada', dias: 7 });
  });
});
