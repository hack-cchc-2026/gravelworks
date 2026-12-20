// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { Page, Shape } from '../api/types';
import { IDENTITY } from '../vista3d/building/similarity';
import { disciplineOfSheets, groupByDiscipline } from './porEspecialidad';
import { resolveSheets } from './resolve';
import { runsOf } from './runs';
import { DEFAULT_RUN_HEIGHT_M } from './disciplines';

const page = (id: string, name: string, n: number): Page => ({ id, project_id: 'p', page_number: n, name, status: 'ready', width_px: 1000, height_px: 1000, dpi: 200, scale: { value: 0.12, custom_value: null, source: 'preset' }, image_url: '' });
const sheets = resolveSheets([page('a', 'A-101 Planta', 1), page('e', 'ELE-101 Planta', 2), page('s', 'SAN-101 Planta', 3)], { sheets: {}, heights: {} });

describe('partidas by specialty', () => {
  it('takes the specialty of the sheets where it was measured, the most frequent first', () => {
    expect(disciplineOfSheets(['e'], sheets)).toBe('electrica');
    expect(disciplineOfSheets(['a', 'e', 'e'], sheets)).toBe('electrica');
    expect(disciplineOfSheets(['a', 'e'], sheets)).toBe('arquitectura');
    expect(disciplineOfSheets([], sheets)).toBeNull();
    expect(disciplineOfSheets(['zz'], sheets)).toBeNull();
  });

  it('groups in the order of the specialties, without a sheet last', () => {
    const items = [
      { n: 'canalización', s: ['e'] },
      { n: 'muro', s: ['a'] },
      { n: 'cañería', s: ['s'] },
      { n: 'suelta', s: [] as string[] },
      { n: 'losa', s: ['a'] },
    ];
    const groups = groupByDiscipline(items, (item) => disciplineOfSheets(item.s, sheets));
    expect(groups.map((g) => [g.discipline, g.items.map((i) => i.n)])).toEqual([
      ['arquitectura', ['muro', 'losa']],
      ['electrica', ['canalización']],
      ['sanitaria', ['cañería']],
      [null, ['suelta']],
    ]);
  });
});

describe('runs of the installations for the 3D view', () => {
  const line = (id: string, x0: number, x1: number): Shape => ({ id, page_id: 'e', condition_id: 'c', type: 'line', points: [{ x: x0, y: 0.5 }, { x: x1, y: 0.5 }], meta: {}, z_index: 0 });

  it('draws lines as polylines in meters at the height of the specialty plus the level elevation', () => {
    const e = page('e', 'ELE-101', 2);
    const [run] = runsOf({ page: e, discipline: 'electrica', shapes: [line('l', 0, 0.1), { ...line('p', 0, 0), type: 'countItem', points: [{ x: 0.1, y: 0.1 }] }], toBase: IDENTITY, base: e, height: DEFAULT_RUN_HEIGHT_M.electrica, elevation: 2.5 });
    expect(run.height).toBeCloseTo(4.8);
    // 1000 px at 200 dpi and 1:100 are 0.3048 / (200 * 0.12) m per px.
    expect(run.points[1].x - run.points[0].x).toBeCloseTo(100 * (0.3048 / 24));
  });

  it('gives nothing for architecture or when the base has no scale', () => {
    const e = page('e', 'ELE-101', 2);
    expect(runsOf({ page: e, discipline: 'arquitectura', shapes: [line('l', 0, 1)], toBase: IDENTITY, base: e, height: 0 })).toEqual([]);
    expect(runsOf({ page: e, discipline: 'electrica', shapes: [line('l', 0, 1)], toBase: IDENTITY, base: { ...e, scale: null }, height: 2 })).toEqual([]);
  });
});
