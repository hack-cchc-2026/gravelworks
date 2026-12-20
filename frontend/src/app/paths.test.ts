// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { viewOf } from './currentView';
import { paths } from './paths';

describe('paths', () => {
  it('spells every route from the ids', () => {
    expect(paths.projects()).toBe('/projects');
    expect(paths.project('p1')).toBe('/projects/p1');
    expect(paths.resumen('p1')).toBe('/projects/p1/resumen');
    expect(paths.equipo()).toBe('/projects/equipo');
    expect(paths.page('p1', 'pg1')).toBe('/projects/p1/pages/pg1');
    expect(paths.itemizado('p1')).toBe('/projects/p1/itemizado');
    expect(paths.gestion('p1')).toBe('/projects/p1/gestion');
    expect(paths.entregables('p1')).toBe('/projects/p1/entregables');
    expect(paths.norma('p1')).toBe('/projects/p1/norma');
    expect(paths.pendientes('p1')).toBe('/projects/p1/pendientes');
    expect(paths.vista3d('p1')).toBe('/projects/p1/3d');
    expect(paths.vista3d('p1', 'pg 1')).toBe('/projects/p1/3d?hoja=pg%201');
  });

  it('puts the active partida in the query of the evidence link', () => {
    expect(paths.pageEvidence('p1', 'pg1', 'c1')).toBe('/projects/p1/pages/pg1?partida=c1');
  });

  it('escapes what would break the query of the evidence link', () => {
    expect(paths.pageEvidence('p1', 'pg1', 'a&b=c d')).toBe('/projects/p1/pages/pg1?partida=a%26b%3Dc%20d');
    expect(paths.pageEvidence('p1', 'pg1', 'Muro ñandú')).toBe('/projects/p1/pages/pg1?partida=Muro%20%C3%B1and%C3%BA');
  });

  it('opens a sheet on what a cubicación revision measured, with or without the partida', () => {
    expect(paths.pageMedicion('p1', 'pg1', 'r1')).toBe('/projects/p1/pages/pg1?cubicacion=r1');
    expect(paths.pageMedicion('p1', 'pg1', 'r1', 'c1')).toBe('/projects/p1/pages/pg1?cubicacion=r1&partida=c1');
    // Without the partida it is the same address as the editor of the revision.
    expect(paths.pageMedicion('p1', 'pg1', 'r1')).toBe(paths.pageEdicion('p1', 'pg1', 'r1'));
  });

  it('escapes the revision and the partida of a measurement link', () => {
    expect(paths.pageMedicion('p1', 'pg1', 'r&1 ñ', 'a&b=c d')).toBe('/projects/p1/pages/pg1?cubicacion=r%261%20%C3%B1&partida=a%26b%3Dc%20d');
    const url = new URL(paths.pageMedicion('p1', 'pg1', 'r&1', 'a=b'), 'http://x');
    expect(url.searchParams.get('cubicacion')).toBe('r&1');
    expect(url.searchParams.get('partida')).toBe('a=b');
  });

  it('builds paths that viewOf reads back to the same screen and ids', () => {
    expect(viewOf(paths.projects())).toEqual({ name: 'projects' });
    expect(viewOf(paths.project('p1'))).toEqual({ name: 'project', projectId: 'p1' });
    expect(viewOf(paths.resumen('p1'))).toEqual({ name: 'resumen', projectId: 'p1' });
    expect(viewOf(paths.equipo())).toEqual({ name: 'projects' });
    expect(viewOf(paths.itemizado('p1'))).toEqual({ name: 'itemizado', projectId: 'p1' });
    expect(viewOf(paths.page('p1', 'pg1'))).toEqual({ name: 'editor', projectId: 'p1', pageId: 'pg1' });
  });
});

describe('viewOf', () => {
  it('treats the root as the projects list', () => {
    expect(viewOf('/')).toEqual({ name: 'projects' });
  });

  it('gives other for a route it does not know', () => {
    expect(viewOf('/nada')).toEqual({ name: 'other' });
    expect(viewOf('/projects/p1/otra')).toEqual({ name: 'other' });
  });
});
