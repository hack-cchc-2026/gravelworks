import { describe, expect, it } from 'vitest';
import type { Condition, Page, Point, Shape } from '../../api/types';
import { polygonArea } from './geometry';
import { bridgesOf, roomsFromWalls } from './walls';

/** The sheet is 10 x 5 m: 1000 x 500 px at 1 cm a pixel (dpi 100, 0.3048 inches of paper per foot). */
const PAGE: Page = {
  id: 'page-1',
  project_id: 'project-1',
  page_number: 1,
  name: 'A-101',
  status: 'ready',
  width_px: 1000,
  height_px: 500,
  dpi: 100,
  scale: { value: 0.3048, custom_value: null, source: 'preset' },
  image_url: '/img',
};

const condition = (id: string, name: string, thicknessM: number | null): Condition => ({
  id,
  project_id: 'project-1',
  name,
  kind: 'linear',
  color: '#C0392B',
  height_in: 92,
  width_in: thicknessM === null ? null : thicknessM / 0.0254,
  depth_in: null,
  diameter_in: null,
  slope_pct: 0,
  drop_run_in: null,
  quantities: [],
  notes: null,
  sort_index: 0,
});

const WALL = condition('c-wall', 'Muro exterior', 0.15);
const PARTITION = condition('c-part', 'Tabique o muro interior', 0.1);
const WINDOW = condition('c-win', 'Ventanas', null);
const CONDITIONS = [WALL, PARTITION, WINDOW];

let counter = 0;
/** A line of a partida through points given in metres on the sheet. */
function line(conditionId: string, ...metres: [number, number][]): Shape {
  const points: Point[] = metres.map(([x, y]) => ({ x: (x * 100) / 1000, y: (y * 100) / 500 }));
  counter += 1;
  return { id: `s-${counter}`, page_id: PAGE.id, condition_id: conditionId, type: 'line', points, meta: {}, z_index: 0 };
}

const wall = (...metres: [number, number][]) => line('c-wall', ...metres);
const partition = (...metres: [number, number][]) => line('c-part', ...metres);

/** A house of 8 x 3 m of axes (1..9 by 1..4), walls closed at the corners. */
const HOUSE = [wall([1, 1], [9, 1], [9, 4], [1, 4], [1, 1])];

const areaOf = (rooms: ReturnType<typeof roomsFromWalls>) => rooms.map((room) => room.areaM2).sort((a, b) => a - b);

describe('roomsFromWalls', () => {
  it('reads a closed house as one room, measured to the face of the walls', () => {
    const rooms = roomsFromWalls(HOUSE, CONDITIONS, PAGE);
    expect(rooms).toHaveLength(1);
    // 8 x 3 m of axes, 0,15 m of wall: (8 - 0,15) x (3 - 0,15).
    expect(rooms[0].areaM2).toBeCloseTo(7.85 * 2.85, 0);
    expect(Math.abs(rooms[0].areaM2 - 7.85 * 2.85)).toBeLessThan(0.02 * 7.85 * 2.85);
    expect(rooms[0].box?.short).toBeCloseTo(2.85, 1);
    expect(rooms[0].box?.long).toBeCloseTo(7.85, 1);
    expect(rooms[0].perimeterM).toBeCloseTo(2 * (7.85 + 2.85), 0);
  });

  it('puts the label point inside the room and gives a stable key', () => {
    const [room] = roomsFromWalls(HOUSE, CONDITIONS, PAGE);
    expect(room.anchor.x).toBeCloseTo(0.5, 2);
    expect(room.anchor.y).toBeCloseTo((2.5 * 100) / 500, 2);
    expect(room.key).toMatch(/^c:\d+:\d+$/);
    expect(roomsFromWalls(HOUSE, CONDITIONS, PAGE)[0].key).toBe(room.key);
  });

  it('splits a rectangle with a partition into two rooms', () => {
    const rooms = roomsFromWalls([...HOUSE, partition([5, 1], [5, 4])], CONDITIONS, PAGE);
    expect(rooms).toHaveLength(2);
    // Each: (4 - 0,075 - 0,05) x 2,85.
    for (const area of areaOf(rooms)) expect(Math.abs(area - 3.875 * 2.85)).toBeLessThan(0.03 * 3.875 * 2.85);
  });

  it('keeps two rooms when the partition has a door in it (a gap of 0,9 m)', () => {
    const rooms = roomsFromWalls([...HOUSE, partition([5, 1], [5, 2.1]), partition([5, 3], [5, 4])], CONDITIONS, PAGE);
    expect(rooms).toHaveLength(2);
  });

  it('keeps the house closed when the door is in the outer wall', () => {
    const withDoor = [wall([1, 1], [9, 1], [9, 4], [5.45, 4]), wall([4.55, 4], [1, 4], [1, 1])];
    const rooms = roomsFromWalls(withDoor, CONDITIONS, PAGE);
    expect(rooms).toHaveLength(1);
    expect(rooms[0].areaM2).toBeGreaterThan(20);
  });

  it('keeps it closed when the door is between an end and the wall across', () => {
    // The partition stops 1 m short of the south wall: a door next to a crossing wall.
    const rooms = roomsFromWalls([...HOUSE, partition([5, 1], [5, 3])], CONDITIONS, PAGE);
    expect(rooms).toHaveLength(2);
  });

  it('does not close an opening wider than 1,2 m: there is no room, it is the outside', () => {
    const open = [wall([1, 1], [9, 1], [9, 4], [6, 4]), wall([4, 4], [1, 4], [1, 1])];
    expect(roomsFromWalls(open, CONDITIONS, PAGE)).toEqual([]);
  });

  it('joins the ends that fall short of the corner by less than 0,30 m', () => {
    const short = [wall([1, 1], [8.8, 1]), wall([9, 1.2], [9, 3.8]), wall([8.8, 4], [1.2, 4]), wall([1, 3.8], [1, 1.2])];
    expect(roomsFromWalls(short, CONDITIONS, PAGE)).toHaveLength(1);
  });

  it('closes a gap the windows fill, even one wider than a door', () => {
    const gap = [wall([1, 1], [9, 1], [9, 4], [6.5, 4]), wall([4.5, 4], [1, 4], [1, 1])];
    expect(roomsFromWalls(gap, CONDITIONS, PAGE)).toEqual([]);
    const window = line('c-win', [4.5, 4], [6.5, 4]);
    expect(roomsFromWalls([...gap, window], CONDITIONS, PAGE)).toHaveLength(1);
  });

  it('reads an L as one room with the area of the L', () => {
    const l = [wall([1, 1], [7, 1], [7, 3], [4, 3], [4, 4.5], [1, 4.5], [1, 1])];
    const rooms = roomsFromWalls(l, CONDITIONS, PAGE);
    expect(rooms).toHaveLength(1);
    // 6 x 3,5 less a 3 x 1,5 notch is 16,5 m² to the axes; the faces take about 1,4 m² of it.
    expect(rooms[0].areaM2).toBeGreaterThan(14.6);
    expect(rooms[0].areaM2).toBeLessThan(15.5);
    // The label point is on the body of the L, not in the notch.
    const { x, y } = rooms[0].anchor;
    const [mx, my] = [x * 10, y * 5];
    expect(mx > 4 && my > 3).toBe(false);
  });

  it('drops the regions under 1 m² and the outside', () => {
    const closet = wall([9.5, 1], [10, 1], [10, 1.5], [9.5, 1.5], [9.5, 1]);
    const rooms = roomsFromWalls([...HOUSE, closet], CONDITIONS, PAGE);
    expect(rooms).toHaveLength(1);
  });

  it('measures a partition with the thickness of its own partida', () => {
    const thin = roomsFromWalls([...HOUSE, partition([5, 1], [5, 4])], CONDITIONS, PAGE);
    const thick = roomsFromWalls([...HOUSE, line('c-wall', [5, 1], [5, 4])], CONDITIONS, PAGE);
    const total = (rooms: typeof thin) => rooms.reduce((sum, room) => sum + room.areaM2, 0);
    expect(total(thin)).toBeGreaterThan(total(thick));
  });

  it('uses 0,15 m when the partida has no thickness', () => {
    const plain = condition('c-plain', 'Muro', null);
    const house = [line('c-plain', [1, 1], [9, 1], [9, 4], [1, 4], [1, 1])];
    const [room] = roomsFromWalls(house, [plain], PAGE);
    expect(Math.abs(room.areaM2 - 7.85 * 2.85)).toBeLessThan(0.02 * 7.85 * 2.85);
  });

  it('returns the rings in normalized coordinates, with a hole for a column in the middle', () => {
    const column = wall([4.9, 2.4], [5.1, 2.4], [5.1, 2.6], [4.9, 2.6], [4.9, 2.4]);
    const [room] = roomsFromWalls([...HOUSE, column], CONDITIONS, PAGE);
    expect(room.rings).toHaveLength(2);
    for (const ring of room.rings) for (const p of ring) expect(p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1).toBe(true);
    // Area of the outline less the hole is what is measured.
    const mpp = 0.01;
    const toMeters = (ring: Point[]) => ring.map((p) => ({ x: p.x * 1000 * mpp, y: p.y * 500 * mpp }));
    expect(polygonArea(room.rings.map(toMeters))).toBeCloseTo(room.areaM2, 1);
  });

  it('does not measure without a scale', () => {
    expect(roomsFromWalls(HOUSE, CONDITIONS, { ...PAGE, scale: null })).toEqual([]);
  });

  it('ignores slabs, counts and lines of other partidas, and a sheet with almost no walls', () => {
    const other = { ...HOUSE[0], condition_id: 'c-other' };
    expect(roomsFromWalls([other], [...CONDITIONS, { ...WALL, id: 'c-other', name: 'Cañería' }], PAGE)).toEqual([]);
    expect(roomsFromWalls([], CONDITIONS, PAGE)).toEqual([]);
  });

  it('reads a wall drawn as a bezier by its curve', () => {
    const bezier: Shape = {
      id: 'curve',
      page_id: PAGE.id,
      condition_id: 'c-wall',
      type: 'lineBezier',
      points: [
        { x: 0.1, y: 0.2 },
        { x: 0.9, y: 0.2 },
      ],
      meta: { control_points: [{ x: 0, y: 0 }, { x: 0, y: 0 }] },
      z_index: 0,
    };
    // Control points on the ends: a straight wall, so with three more it makes a house.
    const rooms = roomsFromWalls([bezier, wall([9, 1], [9, 4], [1, 4], [1, 1])], CONDITIONS, PAGE);
    expect(rooms).toHaveLength(1);
  });
});

describe('bridgesOf', () => {
  it('has nothing to join in a closed house', () => {
    const closed = [
      { a: { x: 0, y: 0 }, b: { x: 4, y: 0 }, half: 0.075 },
      { a: { x: 4, y: 0 }, b: { x: 4, y: 3 }, half: 0.075 },
    ];
    expect(bridgesOf(closed)).toEqual([]);
  });

  it('joins collinear ends a door apart and not those a room apart', () => {
    const seg = (x0: number, x1: number) => ({ a: { x: x0, y: 0 }, b: { x: x1, y: 0 }, half: 0.075 });
    expect(bridgesOf([seg(0, 3), seg(3.9, 7)]).length).toBeGreaterThan(0);
    expect(bridgesOf([seg(0, 3), seg(5, 8)])).toEqual([]);
  });
});
