import { describe, expect, it } from 'vitest';
import type { Condition, Page, Point, Shape } from '../../api/types';
import { buildCuadro, cuadroCsv, cuadroFileName, cuadroText, openingKindOf, openingSize } from './cuadro';
import { formatBox, labelPriority, layoutRoomLabels, roomLabelLines, roomLabelSize } from './labels';
import { cleanName, renamePatch, roomsOf, slabsOf, suggestNames } from './recintos';

/** 1 px of the sheet is 1 cm: dpi 100 and 0.3048 inches of paper per foot. */
const PAGE: Page = {
  id: 'page-1',
  project_id: 'project-1',
  page_number: 1,
  name: 'A-101 Planta',
  status: 'ready',
  width_px: 1000,
  height_px: 500,
  dpi: 100,
  scale: { value: 0.3048, custom_value: null, source: 'preset' },
  image_url: '/img',
};
const NO_SCALE: Page = { ...PAGE, scale: null };

const condition = (id: string, name: string, kind: Condition['kind'], extra: Partial<Condition> = {}): Condition => ({
  id,
  project_id: 'project-1',
  name,
  kind,
  color: '#2F9E44',
  height_in: null,
  width_in: null,
  depth_in: null,
  diameter_in: null,
  slope_pct: 0,
  drop_run_in: null,
  quantities: [],
  notes: null,
  sort_index: 0,
  ...extra,
});

const AREA = condition('c-area', 'Cerámica', 'area');
const DOORS = condition('c-doors', 'Puertas', 'count', { width_in: 35.4331, height_in: 78.7402, sort_index: 1 });
const WINDOWS = condition('c-windows', 'Ventanas', 'linear', { height_in: 47.2441, sort_index: 2 });
const WALL = condition('c-wall', 'Muro exterior', 'linear', { sort_index: 3 });
const CONDITIONS = [AREA, DOORS, WINDOWS, WALL];

const shape = (id: string, conditionId: string, type: Shape['type'], points: Point[], meta: Shape['meta'] = {}): Shape => ({
  id,
  page_id: PAGE.id,
  condition_id: conditionId,
  type,
  points,
  meta,
  z_index: 0,
});

/** Normalized rectangle of the 1000 x 500 sheet, given in pixels. */
const box = (x: number, y: number, w: number, h: number): Point[] =>
  [
    [x, y],
    [x + w, y],
    [x + w, y + h],
    [x, y + h],
  ].map(([px, py]) => ({ x: px / 1000, y: py / 500 }));

// 400 x 300 px = 4,00 x 3,00 m = 12 m², on the left; 200 x 200 px = 2 x 2 m = 4 m², on the right.
const LIVING = shape('s-living', 'c-area', 'polygon', box(100, 100, 400, 300));
const BATH = shape('s-bath', 'c-area', 'polygon', box(600, 250, 200, 200));
const SHAPES: Shape[] = [
  BATH,
  LIVING,
  shape('d1', 'c-doors', 'countItem', [{ x: 0.1, y: 0.1 }]),
  shape('d2', 'c-doors', 'countItem', [{ x: 0.2, y: 0.1 }]),
  shape('w1', 'c-windows', 'line', [{ x: 0.1, y: 0.5 }, { x: 0.2, y: 0.5 }]),
  shape('w2', 'c-windows', 'line', [{ x: 0.3, y: 0.5 }, { x: 0.4, y: 0.5 }]),
  shape('m1', 'c-wall', 'line', [{ x: 0, y: 0 }, { x: 1, y: 0 }]),
];

describe('roomsOf', () => {
  it('takes the area shapes as rooms, in reading order, with the scale of the sheet', () => {
    const rooms = roomsOf(SHAPES, CONDITIONS, PAGE, {});
    expect(rooms.map((room) => room.id)).toEqual(['s-living', 's-bath']);
    const [living] = rooms;
    expect(living.areaM2).toBeCloseTo(12, 6);
    expect(living.perimeterM).toBeCloseTo(14, 6);
    expect(living.box?.short).toBeCloseTo(3, 6);
    expect(living.box?.long).toBeCloseTo(4, 6);
    expect(living.anchor.x).toBeCloseTo(0.3, 6);
    expect(living.anchor.y).toBeCloseTo(0.5, 6);
    expect(living.conditionName).toBe('Cerámica');
  });

  it('subtracts the backouts from the area and adds their walls to the perimeter', () => {
    const holed = shape('s-hole', 'c-area', 'polygon', box(100, 100, 400, 300), { backouts: [box(200, 200, 100, 100)] });
    const [room] = roomsOf([holed], CONDITIONS, PAGE, {});
    expect(room.areaM2).toBeCloseTo(11, 6);
    expect(room.perimeterM).toBeCloseTo(18, 6);
    // The label does not sit in the hole.
    expect(room.anchor.x * 1000 > 200 && room.anchor.x * 1000 < 300 && room.anchor.y * 500 > 200 && room.anchor.y * 500 < 300).toBe(false);
  });

  it('does not measure without a scale: null, never 0', () => {
    const [room] = roomsOf([LIVING], CONDITIONS, NO_SCALE, {});
    expect(room.areaM2).toBeNull();
    expect(room.perimeterM).toBeNull();
    expect(room.box).toBeNull();
  });

  it('skips lines, counts, shapes of an unknown partida and broken polygons', () => {
    const broken = shape('s-broken', 'c-area', 'polygon', [{ x: 0, y: 0 }, { x: Number.NaN, y: 1 }, { x: 1, y: 1 }]);
    const orphan = shape('s-orphan', 'c-gone', 'polygon', box(0, 0, 10, 10));
    expect(roomsOf([...SHAPES.filter((s) => s.type !== 'polygon'), broken, orphan], CONDITIONS, PAGE, {})).toEqual([]);
  });

  it('puts the names in and ignores the ones of shapes that are gone', () => {
    const rooms = roomsOf(SHAPES, CONDITIONS, PAGE, { 's-living': '  Estar   comedor ', 's-gone': 'Fantasma', 's-bath': '   ' });
    expect(rooms.map((room) => room.name)).toEqual(['Estar comedor', null]);
  });
});

describe('names', () => {
  it('cleans a name: single spaces, no longer than the limit', () => {
    expect(cleanName('  Dormitorio   1 ')).toBe('Dormitorio 1');
    expect(cleanName('x'.repeat(100))).toHaveLength(40);
    expect(cleanName('   ')).toBe('');
  });

  it('suggests Recinto 1, 2 in order for the rooms with no name, skipping the numbers in use', () => {
    const three = [...SHAPES, shape('s-third', 'c-area', 'polygon', box(100, 420, 100, 50))];
    const rooms = roomsOf(three, CONDITIONS, PAGE, { 's-bath': 'Recinto 1' });
    expect(suggestNames(rooms)).toEqual({ 's-living': 'Recinto 2', 's-third': 'Recinto 3' });
  });

  it('suggests nothing when every room has a name', () => {
    expect(suggestNames(roomsOf(SHAPES, CONDITIONS, PAGE, { 's-living': 'A', 's-bath': 'B' }))).toEqual({});
  });
});

describe('room labels', () => {
  const rooms = roomsOf(SHAPES, CONDITIONS, PAGE, { 's-living': 'Estar comedor' });
  const [living, bath] = rooms;

  it('writes the box and the area in the comma format', () => {
    expect(formatBox({ short: 3.43, long: 5.012 })).toBe('3,43 × 5,01 m');
    expect(roomLabelLines(living, 'full')).toEqual(['Estar comedor', '3,00 × 4,00 m', '12,00 m²']);
    expect(roomLabelLines(living, 'medium')).toEqual(['Estar comedor', '12,00 m²']);
    expect(roomLabelLines(living, 'small')).toEqual(['12,00 m²']);
    // No name: no name line.
    expect(roomLabelLines(bath, 'full')).toEqual(['2,00 × 2,00 m', '4,00 m²']);
  });

  it('writes only the name without a scale, and nothing when there is no name either', () => {
    const [named] = roomsOf([LIVING], CONDITIONS, NO_SCALE, { 's-living': 'Baño' });
    const [anonymous] = roomsOf([LIVING], CONDITIONS, NO_SCALE, {});
    expect(roomLabelLines(named, 'full')).toEqual(['Baño']);
    expect(roomLabelLines(anonymous, 'full')).toEqual([]);
  });

  it('sizes a label from its widest line', () => {
    const narrow = roomLabelSize(['4 m²']);
    const wide = roomLabelSize(['Estar comedor', '3,00 × 4,00 m', '12,00 m²']);
    expect(wide.width).toBeGreaterThan(narrow.width);
    expect(wide.height).toBeGreaterThan(narrow.height);
  });

  // The sheet is 1000 x 500 px; at zoom 1 it is drawn 1000 x 500 on screen.
  const fit = { offset: { x: 0, y: 0 }, width: 1000, height: 500 };

  it('places every label at a large zoom, centred on the room', () => {
    const placed = layoutRoomLabels(rooms, fit, 1);
    expect(placed.map((label) => [label.id, label.level])).toEqual([
      ['s-living', 'full'],
      ['s-bath', 'full'],
    ]);
    expect(placed[0].x).toBeCloseTo(300);
    expect(placed[0].y).toBeCloseTo(250);
  });

  it('shrinks a label and then hides it as the room gets smaller on screen', () => {
    const levels = (zoom: number) => layoutRoomLabels(rooms, fit, zoom).map((label) => `${label.id}:${label.level}`);
    expect(levels(1)).toContain('s-living:full');
    // At 0.35 the living room is 140 x 105 px: the three lines (about 110 x 46) still fit...
    expect(levels(0.35)).toContain('s-living:full');
    // ...at 0.2 it is 80 x 60: the name no longer fits, and the area does.
    expect(levels(0.2)).toContain('s-living:small');
    // ...and at 0.05 nothing does.
    expect(levels(0.05)).toEqual([]);
  });

  it('never puts one label over another: the second room goes without it', () => {
    // Two rooms of the same size one over the other, closer than the height of a label.
    const near = [
      shape('a', 'c-area', 'polygon', box(0, 0, 400, 14)),
      shape('b', 'c-area', 'polygon', box(0, 14, 400, 14)),
    ];
    const close = roomsOf(near, CONDITIONS, PAGE, {});
    const placed = layoutRoomLabels(close, fit, 1);
    expect(placed.length).toBeLessThan(2);
  });

  it('gives the highlighted room the first spot', () => {
    expect(labelPriority(rooms, 's-bath')[0].id).toBe('s-bath');
    expect(labelPriority(rooms, null)[0].id).toBe('s-living');
  });

  it('draws nothing for a sheet with no size', () => {
    expect(layoutRoomLabels(rooms, { offset: { x: 0, y: 0 }, width: 0, height: 0 }, 1)).toEqual([]);
  });
});

describe('cuadro', () => {
  const rooms = roomsOf(SHAPES, CONDITIONS, PAGE, { 's-living': 'Estar comedor' });
  const cuadro = buildCuadro(rooms, slabsOf(SHAPES, CONDITIONS, PAGE), SHAPES, CONDITIONS, PAGE);

  it('adds up the rooms', () => {
    expect(cuadro.rooms.map((room) => [room.name, room.areaM2])).toEqual([
      ['Estar comedor', expect.closeTo(12, 6)],
      [null, expect.closeTo(4, 6)],
    ]);
    expect(cuadro.totalAreaM2).toBeCloseTo(16, 6);
    expect(cuadro.totalPerimeterM).toBeCloseTo(22, 6);
    expect(cuadro.scaled).toBe(true);
  });

  it('counts doors and windows by partida, with the size the partida carries', () => {
    expect(cuadro.doorCount).toBe(2);
    expect(cuadro.doors).toEqual([expect.objectContaining({ name: 'Puertas', count: 2, size: '0,90 × 2,00 m', lengthM: null })]);
    expect(cuadro.windowCount).toBe(2);
    expect(cuadro.windows).toEqual([expect.objectContaining({ name: 'Ventanas', count: 2, size: 'alto 1,20 m' })]);
    expect(cuadro.windows[0].lengthM).toBeCloseTo(2, 6);
    // The wall is neither.
    expect([...cuadro.doors, ...cuadro.windows].some((row) => row.name === 'Muro exterior')).toBe(false);
  });

  it('knows a door or a window by its name, not by accents or case', () => {
    expect(openingKindOf({ name: 'PUERTA de acceso', kind: 'count' })).toBe('door');
    expect(openingKindOf({ name: 'Ventana corredera', kind: 'count' })).toBe('window');
    expect(openingKindOf({ name: 'Puertas', kind: 'area' })).toBeNull();
    expect(openingKindOf({ name: 'Portón', kind: 'count' })).toBeNull();
  });

  it('writes a size only from what the partida has', () => {
    expect(openingSize({ kind: 'count', width_in: null, height_in: null })).toBeNull();
    expect(openingSize({ kind: 'count', width_in: 35.4331, height_in: null })).toBe('ancho 0,90 m');
  });

  it('leaves out a partida with no marks on this sheet', () => {
    const none = buildCuadro(rooms, [], SHAPES.filter((s) => s.condition_id !== 'c-doors'), CONDITIONS, PAGE);
    expect(none.doors).toEqual([]);
    expect(none.doorCount).toBe(0);
  });

  it('has no numbers without a scale', () => {
    const blind = buildCuadro(roomsOf(SHAPES, CONDITIONS, NO_SCALE, {}), [], SHAPES, CONDITIONS, NO_SCALE);
    expect(blind.scaled).toBe(false);
    expect(blind.totalAreaM2).toBeNull();
    expect(blind.rooms.every((room) => room.areaM2 === null)).toBe(true);
    // Counts do not depend on the scale.
    expect(blind.doorCount).toBe(2);
    expect(blind.windows[0].lengthM).toBeNull();
  });

  it('writes the CSV for a spreadsheet in Spanish: BOM, semicolons, decimal commas', () => {
    const csv = cuadroCsv(cuadro, 'A-101 Planta');
    expect(csv.startsWith('\uFEFF')).toBe(true);
    const lines = csv.slice(1).trimEnd().split('\r\n');
    expect(lines).toContain('Recinto;Partida;Superficie (m²);Perímetro (m)');
    expect(lines).toContain('Estar comedor;Cerámica;12,00;14,00');
    expect(lines).toContain('Sin nombre;Cerámica;4,00;8,00');
    expect(lines).toContain('Total;;16,00;22,00');
    expect(lines).toContain('Puertas;Puertas;2;0,90 × 2,00 m;');
    expect(lines).toContain('Ventanas;Ventanas;2;alto 1,20 m;2,00');
    expect(lines[lines.length - 1]).toBe('Total construido (m²);16,00');
  });

  it('guards a name that starts like a formula and quotes one with the separator', () => {
    const risky = buildCuadro(roomsOf(SHAPES, CONDITIONS, PAGE, { 's-living': '=1+1', 's-bath': 'Baño; visita' }), [], SHAPES, CONDITIONS, PAGE);
    const csv = cuadroCsv(risky, 'Hoja');
    expect(csv).toContain("'=1+1;Cerámica");
    expect(csv).toContain('"Baño; visita";Cerámica');
  });

  it('leaves the numbers empty in the CSV and «—» in the text without a scale', () => {
    const blind = buildCuadro(roomsOf(SHAPES, CONDITIONS, NO_SCALE, {}), [], SHAPES, CONDITIONS, NO_SCALE);
    expect(cuadroCsv(blind, 'Hoja')).toContain('Sin nombre;Cerámica;;');
    expect(cuadroText(blind, 'Hoja')).toContain('Total\t—\t—');
  });

  it('writes the text to copy with tabs', () => {
    const text = cuadroText(cuadro, 'A-101 Planta');
    expect(text.split('\n')[0]).toBe('Cuadro de superficies\tA-101 Planta');
    expect(text).toContain('Estar comedor\t12,00\t14,00');
    expect(text).toContain('Puertas\tPuertas\t2\t0,90 × 2,00 m');
    expect(text.endsWith('Total construido (m²)\t16,00')).toBe(true);
  });

  it('names the file after the project and the sheet', () => {
    expect(cuadroFileName('Quinta Monroy · rev. B', 'ARQ-01 Planta')).toBe('quinta-monroy-rev-b-arq-01-planta-cuadro.csv');
    expect(cuadroFileName(undefined, undefined)).toBe('proyecto-hoja-cuadro.csv');
  });
});

describe('slabs and rooms from the walls', () => {
  const SLAB = condition('c-slab', 'Losa e=15 cm', 'area');
  const RAFT = condition('c-raft', 'Radier', 'area');
  const MURO = condition('c-muro', 'Muro exterior', 'linear', { width_in: 5.9055 });
  const ALL = [...CONDITIONS, SLAB, RAFT, MURO];
  const slab = shape('s-slab', 'c-slab', 'polygon', box(100, 100, 800, 300));
  const raft = shape('s-raft', 'c-raft', 'polygon', box(100, 100, 800, 300));
  /** A house of 8 x 3 m of axes, as lines. */
  const house = (dx = 0): Shape[] =>
    [
      [[1, 1], [9, 1], [9, 4], [1, 4], [1, 1]],
    ].map((pts) => shape('w-house', 'c-muro', 'line', pts.map(([x, y]) => ({ x: (x * 100 + dx * 100) / 1000, y: (y * 100) / 500 }))));
  const partition = (): Shape => shape('w-part', 'c-muro', 'line', [{ x: 0.5, y: 0.2 }, { x: 0.5, y: 0.8 }]);

  it('takes the slab, raft and floor polygons out of the rooms and lists them apart', () => {
    expect(roomsOf([slab, raft], ALL, PAGE, {})).toEqual([]);
    const slabs = slabsOf([slab, raft, LIVING], ALL, PAGE);
    expect(slabs.map((s) => [s.conditionName, s.areaM2])).toEqual([
      ['Losa e=15 cm', expect.closeTo(24, 6)],
      ['Radier', expect.closeTo(24, 6)],
    ]);
  });

  it('does not add the slab to the rooms: drawn rooms win and the slab is a line of its own', () => {
    const shapes = [slab, raft, LIVING, BATH, ...house()];
    const rooms = roomsOf(shapes, ALL, PAGE, {});
    expect(rooms.map((room) => [room.source, room.id])).toEqual([
      ['drawn', 's-living'],
      ['drawn', 's-bath'],
    ]);
    const cuadro = buildCuadro(rooms, slabsOf(shapes, ALL, PAGE), shapes, ALL, PAGE);
    expect(cuadro.totalAreaM2).toBeCloseTo(16, 6);
    expect(cuadro.slabAreaM2).toBeCloseTo(48, 6);
    expect(cuadro.builtM2).toBeCloseTo(48, 6);
    expect(cuadro.source).toBe('drawn');
    const csv = cuadroCsv(cuadro, 'Hoja');
    // The slab and the raft are one line: their surfaces added.
    expect(csv).toContain('Superficie de losa;Losa e=15 cm, Radier;48,00;');
    expect(csv).toContain('Total;;16,00;');
  });

  it('reads the rooms from the walls when no room is drawn', () => {
    const shapes = [slab, ...house(), partition()];
    const rooms = roomsOf(shapes, ALL, PAGE, {});
    expect(rooms).toHaveLength(2);
    expect(rooms.every((room) => room.source === 'walls' && /^c:\d+:\d+$/.test(room.id))).toBe(true);
    const cuadro = buildCuadro(rooms, slabsOf(shapes, ALL, PAGE), shapes, ALL, PAGE);
    expect(cuadro.source).toBe('walls');
    // The rooms measure the inside; the slab keeps its own surface and the built total is the slab's.
    expect(cuadro.totalAreaM2).toBeLessThan(24);
    expect(cuadro.builtM2).toBeCloseTo(24, 6);
  });

  it('without a slab the built total is the sum of the rooms', () => {
    const shapes = [...house(), partition()];
    const rooms = roomsOf(shapes, ALL, PAGE, {});
    const cuadro = buildCuadro(rooms, [], shapes, ALL, PAGE);
    expect(cuadro.builtM2).toBe(cuadro.totalAreaM2);
  });

  it('names a room from the walls by its centroid and keeps the name when a measurement moves the walls a little', () => {
    const [first] = roomsOf([...house()], ALL, PAGE, {});
    const named = roomsOf([...house()], ALL, PAGE, { [first.id]: 'Estar comedor' });
    expect(named[0].name).toBe('Estar comedor');
    expect(named[0].storedKey).toBe(first.id);
    // The walls move 5 cm: another key, the same room.
    const moved = roomsOf([...house(0.05)], ALL, PAGE, { [first.id]: 'Estar comedor' });
    expect(moved[0].id).not.toBe(first.id);
    expect(moved[0].name).toBe('Estar comedor');
    expect(moved[0].storedKey).toBe(first.id);
    // Renaming it saves under the key it has now and empties the old one.
    expect(renamePatch(moved[0], 'Living')).toEqual({ [moved[0].id]: 'Living', [first.id]: '' });
  });

  it('does not lend a name to a room far from where it was saved', () => {
    const [first] = roomsOf([...house()], ALL, PAGE, {});
    const far = roomsOf([...house(0.8)], ALL, PAGE, { [first.id]: 'Estar comedor' });
    expect(far[0].name).toBeNull();
  });

  it('suggests names for the rooms from the walls too', () => {
    const rooms = roomsOf([...house(), partition()], ALL, PAGE, {});
    expect(Object.values(suggestNames(rooms)).sort()).toEqual(['Recinto 1', 'Recinto 2']);
    expect(Object.keys(suggestNames(rooms)).sort()).toEqual(rooms.map((room) => room.id).sort());
  });
});
