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
