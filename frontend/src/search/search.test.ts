// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { Condition, Page, Project } from '../api/types';
import { MAX_PER_GROUP, normalize, search } from './search';

const project = (name: string, id = name): Project => ({ id, name, created_at: '2026-12-18T00:00:00Z' });
const page = (name: string, status: Page['status'] = 'ready'): Page => ({
  id: name,
  project_id: 'p',
  page_number: 1,
  name,
  status,
  width_px: null,
  height_px: null,
  dpi: null,
  scale: null,
  image_url: '',
});
const condition = (name: string): Condition => ({
  id: name,
  project_id: 'p',
  name,
  kind: 'area',
  color: '#1C7ED6',
  height_in: null,
  width_in: null,
  depth_in: null,
  diameter_in: null,
  slope_pct: 0,
  drop_run_in: null,
  quantities: [],
  notes: null,
  sort_index: 0,
});

describe('normalize', () => {
  it('drops accents and case', () => {
    expect(normalize('Área ÑUÑOA Técnica')).toBe('area nunoa tecnica');
  });
});

describe('search', () => {
  it('matches without accents nor case, both ways', () => {
    const sources = { projects: [project('Edificio Ñuñoa')], conditions: [condition('Losa de hormigón')] };
    expect(search('nunoa', sources)[0].items.map((item) => item.label)).toEqual(['Edificio Ñuñoa']);
    expect(search('HORMIGON', sources)[0].items.map((item) => item.label)).toEqual(['Losa de hormigón']);
    expect(search('hormigón', { conditions: [condition('Hormigon pobre')] })[0].items).toHaveLength(1);
  });

  it('needs every word, in any order', () => {
    const sources = { pages: [page('A-101 Planta general'), page('A-102 Planta de techumbre')] };
    expect(search('general planta', sources)[0].items.map((item) => item.label)).toEqual(['A-101 Planta general']);
    expect(search('planta', sources)[0].items).toHaveLength(2);
  });

  it('groups in order, leaves empty groups out and keeps five per group', () => {
    const projects = Array.from({ length: 8 }, (_, i) => project(`Muro ${i}`));
    const groups = search('muro', { projects, pages: [page('Planta')], conditions: [condition('Muro perimetral')] });
    expect(groups.map((group) => group.label)).toEqual(['Proyectos', 'Partidas']);
    expect(groups[0].items).toHaveLength(MAX_PER_GROUP);
  });

  it('gives nothing for a blank query', () => {
    expect(search('   ', { projects: [project('Sede')] })).toEqual([]);
  });

  it('tells whether a sheet can open in the editor', () => {
    const [group] = search('techo', { pages: [page('Techo', 'pending')] });
    expect(group.items[0]).toMatchObject({ type: 'page', ready: false, projectId: 'p' });
  });
});

describe('normalize, edges', () => {
  it('reads a decomposed accent (n + combining tilde) the same as the composed letter', () => {
    expect(normalize('Nu\u0303n\u0303oa')).toBe('nunoa');
    expect(normalize('')).toBe('');
  });

  it('leaves digits, dashes and symbols alone', () => {
    expect(normalize('A-101 (2º piso)')).toBe('a-101 (2o piso)');
  });
});

describe('search, edges', () => {
  it('finds a sheet by its number and by part of a word', () => {
    expect(search('a-101', { pages: [page('A-101 Planta'), page('A-102 Planta')] })[0].items.map((i) => i.label)).toEqual(['A-101 Planta']);
    expect(search('plan', { pages: [page('Planta')] })[0].items).toHaveLength(1);
  });

  it('ignores extra spaces around and between the words', () => {
    expect(search('   planta    general  ', { pages: [page('Planta general')] })[0].items).toHaveLength(1);
  });

  it('gives nothing when the sources are empty or missing', () => {
    expect(search('muro', {})).toEqual([]);
    expect(search('muro', { projects: [], pages: [], conditions: [] })).toEqual([]);
  });

  it('gives nothing when no word matches, and every word has to', () => {
    expect(search('losa', { conditions: [condition('Muro perimetral')] })).toEqual([]);
    expect(search('muro losa', { conditions: [condition('Muro perimetral')] })).toEqual([]);
  });

  it('keeps the first five in the order they come, not the best five', () => {
    const projects = Array.from({ length: 7 }, (_, i) => project(`Sede ${i}`));
    expect(search('sede', { projects })[0].items.map((i) => i.label)).toEqual(['Sede 0', 'Sede 1', 'Sede 2', 'Sede 3', 'Sede 4']);
  });

  it('only a ready sheet is marked ready, and a condition carries its color and project', () => {
    const groups = search('x', { pages: [page('x1', 'failed'), page('x2', 'pending')], conditions: [condition('x3')] });
    expect(groups[0].items).toMatchObject([{ ready: false }, { ready: false }]);
    expect(groups[1].items[0]).toMatchObject({ type: 'condition', color: '#1C7ED6', projectId: 'p' });
  });

  it('is not case or accent sensitive for the word typed with the accent', () => {
    expect(search('ÁREA', { conditions: [condition('area techo')] })[0].items).toHaveLength(1);
  });
});

describe('search, ordinal marks', () => {
  it('«º» and «ª» are read as «o» and «a», both ways', () => {
    expect(normalize('2º piso 1ª etapa')).toBe('2o piso 1a etapa');
    expect(search('2o piso', { pages: [page('Planta 2º piso')] })[0].items.map((i) => i.label)).toEqual(['Planta 2º piso']);
    expect(search('2º piso', { pages: [page('Planta 2o piso')] })[0].items).toHaveLength(1);
    expect(search('1a etapa', { conditions: [condition('Radier 1ª etapa')] })[0].items).toHaveLength(1);
    expect(search('1ª', { conditions: [condition('Radier 1a etapa')] })[0].items).toHaveLength(1);
  });

  it('does not match a different number', () => {
    expect(search('3o piso', { pages: [page('Planta 2º piso')] })).toEqual([]);
  });
});
