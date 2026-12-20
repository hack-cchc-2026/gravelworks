// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { Condition, Page, Shape } from '../api/types';
import { ACI_RGB, aciColor, buildDxf, COUNT_RADIUS_M, dxfProblem, layerName } from './dxf';

/** The sample sheet: 7200×4800 px at 200 dpi, 1:100. It is 91.44 × 60.96 m on the ground. */
function sheet(overrides: Partial<Page> = {}): Page {
  return {
    id: 'pg-1',
    project_id: 'pr-1',
    page_number: 1,
    name: 'A-101 Planta piso tipo',
    status: 'ready',
    width_px: 7200,
    height_px: 4800,
    dpi: 200,
    scale: { value: 12 / 100, custom_value: null, source: 'preset' },
    image_url: '/api/pages/pg-1/image',
    ...overrides,
  };
}

function condition(id: string, name: string, kind: Condition['kind'], color: string, sort_index = 0): Condition {
  return {
    id,
    project_id: 'pr-1',
    name,
    kind,
    color,
    height_in: null,
    width_in: null,
    depth_in: null,
    diameter_in: null,
    slope_pct: 0,
    drop_run_in: null,
    quantities: [],
    notes: null,
    sort_index,
  };
}

let next = 0;
function shape(condition_id: string, type: Shape['type'], points: [number, number][], meta: Shape['meta'] = {}): Shape {
  next += 1;
  return { id: `s-${next}`, page_id: 'pg-1', condition_id, type, points: points.map(([x, y]) => ({ x, y })), meta, z_index: 0 };
}

/** The file as (group code, value) pairs, checking the line structure on the way. */
function pairs(text: string): [number, string][] {
  expect(text.endsWith('\r\n')).toBe(true);
  const lines = text.slice(0, -2).split('\r\n');
  expect(lines.length % 2).toBe(0);
  const out: [number, string][] = [];
  for (let i = 0; i < lines.length; i += 2) {
    expect(lines[i]).toMatch(/^ *\d+$/);
    out.push([Number(lines[i]), lines[i + 1]]);
  }
  return out;
}

type Entity = { type: string; codes: [number, string][] };

/** The entities of the ENTITIES section, each with its own group codes. */
function entities(text: string): Entity[] {
  const all = pairs(text);
  const start = all.findIndex(([c, v], i) => c === 2 && v === 'ENTITIES' && all[i - 1][1] === 'SECTION');
  const out: Entity[] = [];
  for (const [code, value] of all.slice(start + 1)) {
    if (code === 0 && value === 'ENDSEC') break;
    if (code === 0) out.push({ type: value, codes: [] });
    else out[out.length - 1].codes.push([code, value]);
  }
  return out;
}

const get = (e: Entity, code: number) => e.codes.find(([c]) => c === code)?.[1];
const xy = (e: Entity) => [Number(get(e, 10)), Number(get(e, 20))];

/** Names and colours of the LAYER table. */
function layerTable(text: string): [string, number][] {
  const all = pairs(text);
  const out: [string, number][] = [];
  all.forEach(([code, value], i) => {
    if (code === 0 && value === 'LAYER') {
      const rest = all.slice(i + 1, all.findIndex(([c], j) => j > i && c === 0));
      out.push([rest.find(([c]) => c === 2)?.[1] ?? '', Number(rest.find(([c]) => c === 62)?.[1])]);
    }
  });
  return out;
}

const muro = condition('c-muro', 'Muro de hormigón e=20 cm', 'linear', '#D9480F', 0);
const losa = condition('c-losa', 'Losa  cielo 1° piso', 'area', '#1971C2', 1);
const enchufe = condition('c-ench', 'Enchufes', 'count', '#2F9E44', 2);

describe('buildDxf', () => {
  it('is an ASCII R12 file with header, tables, entities and EOF, in CRLF and without BOM', () => {
    const text = buildDxf({ page: sheet(), shapes: [shape('c-muro', 'line', [[0, 0], [1, 1]])], conditions: [muro] });
    expect(text.charCodeAt(0)).not.toBe(0xfeff);
    expect(/^[\x20-\x7e\r\n]*$/.test(text)).toBe(true);
    expect(text.replace(/\r\n/g, '')).not.toContain('\n');

    const all = pairs(text);
    const sections = all.filter(([c], i) => c === 2 && all[i - 1]?.[1] === 'SECTION').map(([, v]) => v);
    expect(sections).toEqual(['HEADER', 'TABLES', 'ENTITIES']);
    expect(all[all.length - 1]).toEqual([0, 'EOF']);
    const version = all.findIndex(([c, v]) => c === 9 && v === '$ACADVER');
    expect(all[version + 1]).toEqual([1, 'AC1009']);
    expect(all.some(([c, v]) => c === 9 && v === '$INSUNITS')).toBe(false);
    // Every layer uses a line type that the file defines.
    expect(all.some(([c, v], i) => c === 2 && v === 'CONTINUOUS' && all[i - 1][1] === 'LTYPE')).toBe(true);
    // Numbers never in exponent form nor negative zero.
    for (const [code, value] of all) if (code >= 10 && code < 60) expect(value).toMatch(/^-?\d+\.\d{4}$/);
    expect(text).not.toMatch(/-0\.0000/);
  });

  it('converts to metres at 1:100 and flips Y: the top-left corner of the sheet is at (0, 60.96)', () => {
    const text = buildDxf({
      page: sheet(),
      shapes: [shape('c-muro', 'line', [[0, 0], [1, 0], [1, 1], [0.5, 0.25]])],
      conditions: [muro],
    });
    const [polyline, ...rest] = entities(text).filter((e) => e.type !== 'TEXT');
    expect(polyline.type).toBe('POLYLINE');
    expect(get(polyline, 66)?.trim()).toBe('1');
    expect(get(polyline, 70)?.trim()).toBe('0');
    const vertices = rest.filter((e) => e.type === 'VERTEX');
    expect(vertices.map(xy)).toEqual([
      [0, 60.96],
      [91.44, 60.96],
      [91.44, 0],
      [45.72, 45.72],
    ]);
    expect(vertices.every((v) => get(v, 8) === 'MURO_DE_HORMIGON_E_20_CM')).toBe(true);
    expect(rest[rest.length - 1].type).toBe('SEQEND');

    const all = pairs(text);
    const extmax = all.findIndex(([c, v]) => c === 9 && v === '$EXTMAX');
    expect(Number(all[extmax + 1][1])).toBe(91.44);
    expect(Number(all[extmax + 2][1])).toBeGreaterThanOrEqual(60.96);
  });

  it('follows the scale: at 1:50 the same sheet is half as large', () => {
    const text = buildDxf({
      page: sheet({ scale: { value: 12 / 50, custom_value: null, source: 'preset' } }),
      shapes: [shape('c-muro', 'line', [[1, 0], [0, 1]])],
      conditions: [muro],
    });
    expect(entities(text).filter((e) => e.type === 'VERTEX').map(xy)).toEqual([
      [45.72, 30.48],
      [0, 0],
    ]);
  });

  it('writes the units in a note above the sheet, in ASCII', () => {
    const text = buildDxf({ page: sheet({ name: 'Planta 1° piso — ampliación' }), shapes: [], conditions: [muro] });
    const note = entities(text).find((e) => e.type === 'TEXT');
    expect(get(note as Entity, 1)).toBe('GravelWorks - Planta 1  piso   ampliacion - unidades: metros, escala 1:100');
    expect(get(note as Entity, 8)).toBe('0');
    expect(xy(note as Entity)[1]).toBeGreaterThan(60.96);
  });

  it('makes one layer per partida with shapes, named without accents or spaces, with a close ACI colour', () => {
    const unused = condition('c-nada', 'Sin formas', 'linear', '#000000', 3);
    const text = buildDxf({
      page: sheet(),
      shapes: [
        shape('c-ench', 'countItem', [[0.5, 0.5]]),
        shape('c-muro', 'line', [[0, 0], [1, 0]]),
        shape('c-losa', 'polygon', [[0, 0], [0.5, 0], [0.5, 0.5]]),
      ],
      conditions: [enchufe, unused, losa, muro],
    });
    const layers = layerTable(text);
    expect(layers.map(([name]) => name)).toEqual(['0', 'MURO_DE_HORMIGON_E_20_CM', 'LOSA_CIELO_1_PISO', 'ENCHUFES']);
    for (const [name] of layers) expect(name).toMatch(/^[A-Z0-9_$-]{1,31}$/);
    const color = Object.fromEntries(layers);
    // Orange, blue and green partidas land in their hue family.
    expect(color.MURO_DE_HORMIGON_E_20_CM).toBeGreaterThanOrEqual(10);
    expect(color.MURO_DE_HORMIGON_E_20_CM).toBeLessThanOrEqual(39);
    expect(color.LOSA_CIELO_1_PISO).toBeGreaterThanOrEqual(130);
    expect(color.LOSA_CIELO_1_PISO).toBeLessThanOrEqual(169);
    expect(color.ENCHUFES).toBeGreaterThanOrEqual(70);
    expect(color.ENCHUFES).toBeLessThanOrEqual(119);
  });

  it('puts an area as a closed polyline and its backouts on the -HUECOS layer', () => {
    const area = shape('c-losa', 'polygon', [[0.1, 0.1], [0.9, 0.1], [0.9, 0.9], [0.1, 0.9]], {
      backouts: [[[0.2, 0.2], [0.3, 0.2], [0.3, 0.3]].map(([x, y]) => ({ x, y }))],
    });
    const text = buildDxf({ page: sheet(), shapes: [area], conditions: [losa] });
    expect(layerTable(text).map(([name]) => name)).toEqual(['0', 'LOSA_CIELO_1_PISO', 'LOSA_CIELO_1_PISO-HUECOS']);
    const polylines = entities(text).filter((e) => e.type === 'POLYLINE');
    expect(polylines.map((p) => [get(p, 8), get(p, 70)?.trim()])).toEqual([
      ['LOSA_CIELO_1_PISO', '1'],
      ['LOSA_CIELO_1_PISO-HUECOS', '1'],
    ]);
    const holeVertices = entities(text).filter((e) => e.type === 'VERTEX' && get(e, 8) === 'LOSA_CIELO_1_PISO-HUECOS');
    expect(holeVertices).toHaveLength(3);
  });

  it('marks a count with a point and a small circle, without blocks', () => {
    const text = buildDxf({ page: sheet(), shapes: [shape('c-ench', 'countItem', [[0.25, 0.75]])], conditions: [enchufe] });
    const marks = entities(text).filter((e) => e.type !== 'TEXT');
    expect(marks.map((e) => e.type)).toEqual(['POINT', 'CIRCLE']);
    expect(marks.map(xy)).toEqual([
      [22.86, 15.24],
      [22.86, 15.24],
    ]);
    expect(Number(get(marks[1], 40))).toBe(COUNT_RADIUS_M);
    expect(text).not.toContain('INSERT');
    expect(text).not.toContain('BLOCKS');
  });

  it('cuts a curved line into straight pieces that start and end on its points', () => {
    const curve = shape('c-muro', 'lineBezier', [[0, 0.5], [1, 0.5]], { control_points: [{ x: 0.25, y: -0.25 }, { x: 0.75, y: -0.25 }] });
    const vertices = entities(buildDxf({ page: sheet(), shapes: [curve], conditions: [muro] })).filter((e) => e.type === 'VERTEX');
    expect(vertices.length).toBeGreaterThan(10);
    expect(xy(vertices[0])).toEqual([0, 30.48]);
    expect(xy(vertices[vertices.length - 1])).toEqual([91.44, 30.48]);
  });

  it('keeps layer names unique, never 0, and skips shapes of an unknown partida', () => {
    const long = 'Muro perimetral de hormigón armado';
    const a = condition('c-a', long + ' A', 'linear', '#FF0000', 0);
    const b = condition('c-b', long + ' B', 'linear', '#FF0000', 1);
    const zero = condition('c-0', '0', 'linear', '#FF0000', 2);
    const symbols = condition('c-s', '***', 'linear', '#FF0000', 3);
    const text = buildDxf({
      page: sheet(),
      shapes: [
        shape('c-a', 'line', [[0, 0], [1, 1]]),
        shape('c-b', 'line', [[0, 0], [1, 1]]),
        shape('c-0', 'line', [[0, 0], [1, 1]]),
        shape('c-s', 'line', [[0, 0], [1, 1]]),
        shape('c-gone', 'line', [[0, 0], [1, 1]]),
      ],
      conditions: [a, b, zero, symbols],
    });
    const names = layerTable(text).map(([name]) => name);
    expect(names).toEqual(['0', 'MURO_PERIMETRAL_DE_HORMI', 'MURO_PERIMETRAL_DE_HOR_2', '0_2', 'PARTIDA']);
    expect(new Set(names).size).toBe(names.length);
    expect(entities(text).filter((e) => e.type === 'POLYLINE')).toHaveLength(4);
  });

  it('refuses a sheet without scale, size or dpi', () => {
    expect(dxfProblem(sheet())).toBeNull();
    expect(dxfProblem(sheet({ scale: null }))).toBe('missing_scale');
    expect(dxfProblem(sheet({ dpi: null }))).toBe('invalid_dpi');
    expect(dxfProblem(sheet({ width_px: null }))).toBe('missing_size');
    expect(() => buildDxf({ page: sheet({ scale: null }), shapes: [], conditions: [] })).toThrow(/missing_scale/);
  });
});

describe('layerName', () => {
  it('drops accents and turns spaces and symbols into _', () => {
    expect(layerName('Cerámica baño')).toBe('CERAMICA_BANO');
    expect(layerName('  Tabique e=10 cm  ')).toBe('TABIQUE_E_10_CM');
    expect(layerName('Ñandú')).toBe('NANDU');
    expect(layerName('')).toBe('PARTIDA');
  });
});

describe('aciColor', () => {
  it('maps the primaries to their index', () => {
    expect(['#FF0000', '#FFFF00', '#00FF00', '#00FFFF', '#0000FF', '#FF00FF'].map(aciColor)).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it('uses the 256 colours of the AutoCAD table and picks an exact match', () => {
    expect(ACI_RGB).toHaveLength(256);
    expect(ACI_RGB[11]).toBe(0xff7f7f);
    expect(ACI_RGB[32]).toBe(0xa55200);
    expect(ACI_RGB[147]).toBe(0x26424c);
    expect(aciColor('#A55200')).toBe(32);
    expect(aciColor('#5291A5')).toBe(143);
    expect(aciColor('#808080')).toBe(8);
  });

  it('never picks 0 nor 7, even for black and white', () => {
    expect(aciColor('#000000')).not.toBe(0);
    expect(aciColor('#FFFFFF')).not.toBe(7);
  });

  it('falls back to 7 when the colour cannot be read', () => {
    expect(aciColor('red')).toBe(7);
  });
});
