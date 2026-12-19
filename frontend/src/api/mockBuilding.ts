/**
 * Layout of the sample residential building ("Edificio Las Araucarias"), in metres
 * on the sheet. The synthetic plan (mockPlan) draws it and the seed (mock.ts)
 * measures it from the same data, so what is drawn and what is measured agree.
 *
 * A typical floor of 28 x 14 m: a stair and elevator core at the west end, a
 * 2 m corridor and three apartments on each side. Rev. B moves the bedroom
 * partitions, adds a column, enlarges the elevator shaft and drops two kitchen
 * sinks, so the "compare versions" screen has real differences to show.
 */
export type Pt = readonly [number, number];
export type BuildingSheet = 'floorA' | 'floorB' | 'foundations';

/** Footprint and where it sits on the sheet (metres from the top left corner). */
export const BUILDING = { width: 28, depth: 14, ox: 32, oy: 20 } as const;

export const WALL_THICKNESS = 0.2;
export const PARTITION_THICKNESS = 0.1;
export const COLUMN_SIZE = 0.3;
export const STOREY_HEIGHT = 2.4;
export const SLAB_THICKNESS = 0.15;
export const RAFT_THICKNESS = 0.1;

/** A straight run of wall between two openings. `capA`/`capB`: that end meets another wall. */
export type Piece = { a: Pt; b: Pt; capA: boolean; capB: boolean };
export type Door = { c: Pt; w: number; horizontal: boolean; swing: 1 | -1 };
export type FixtureKind = 'wc' | 'basin' | 'shower' | 'sink';
export type Fixture = { kind: FixtureKind; c: Pt };
export type RoomLabel = { text: string; c: Pt; size: number };

export type BuildingLayout = {
  /** Concrete walls (e=20 cm), cut at the doors. */
  walls: Piece[];
  /** Partitions (e=10 cm), cut at the doors. */
  partitions: Piece[];
  columns: Pt[];
  doors: Door[];
  fixtures: Fixture[];
  slab: Pt[];
  slabBackouts: Pt[][];
  raft: Pt[];
  labels: RoomLabel[];
  /** Interior grid lines of the dimension chains, in metres from the building corner. */
  chainX: number[];
  chainY: number[];
};

const { width: W, depth: D, ox, oy } = BUILDING;
const at = (x: number, y: number): Pt => [ox + x, oy + y];
const rect = (x1: number, y1: number, x2: number, y2: number): Pt[] => [at(x1, y1), at(x2, y1), at(x2, y2), at(x1, y2)];

type Wall = { a: Pt; b: Pt };
/** Normalised so `a` is the left / top end. */
function wall(p: Pt, q: Pt): Wall {
  return p[0] < q[0] || p[1] < q[1] ? { a: p, b: q } : { a: q, b: p };
}

/** Cuts a wall at the doors that sit on it. */
function cut(w: Wall, doors: Door[]): Piece[] {
  const horizontal = Math.abs(w.a[1] - w.b[1]) < 1e-9;
  const length = horizontal ? w.b[0] - w.a[0] : w.b[1] - w.a[1];
  const along = (p: Pt) => (horizontal ? p[0] - w.a[0] : p[1] - w.a[1]);
  const across = (p: Pt) => (horizontal ? p[1] - w.a[1] : p[0] - w.a[0]);
  const gaps = doors
    .filter((d) => d.horizontal === horizontal && Math.abs(across(d.c)) < 1e-6 && along(d.c) > 0 && along(d.c) < length)
    .map((d) => [along(d.c) - d.w / 2, along(d.c) + d.w / 2] as const)
    .sort((x, y) => x[0] - y[0]);

  const point = (s: number): Pt => (horizontal ? [w.a[0] + s, w.a[1]] : [w.a[0], w.a[1] + s]);
  const pieces: Piece[] = [];
  let start = 0;
  for (const [from, to] of gaps) {
    if (from - start > 1e-6) pieces.push({ a: point(start), b: point(from), capA: start === 0, capB: false });
    start = to;
  }
  if (length - start > 1e-6) pieces.push({ a: point(start), b: point(length), capA: start === 0, capB: true });
  return pieces;
}

export function buildingLayout(sheet: BuildingSheet): BuildingLayout {
  const revB = sheet === 'floorB';
  /** East partition of the bedroom, from the apartment's own west wall. */
  const bedroomEdge = revB ? 4.6 : 3.8;

  const units = [4, 12, 20].flatMap((x0) => [false, true].map((south) => ({ x0, south })));
  const map = (unit: { x0: number; south: boolean }, u: number, v: number): Pt => at(unit.x0 + u, unit.south ? D - v : v);

  // Doors.
  const doors: Door[] = [
    { c: at(2, D), w: 1.2, horizontal: true, swing: -1 },
    { c: at(4, 7), w: 1.2, horizontal: false, swing: 1 },
    { c: at(2, 7), w: 0.9, horizontal: true, swing: -1 },
  ];
  for (const unit of units) {
    doors.push({ c: map(unit, 3.2, 6), w: 0.9, horizontal: true, swing: unit.south ? 1 : -1 });
    doors.push({ c: map(unit, 2.6, 4.7), w: 0.8, horizontal: false, swing: -1 });
    doors.push({ c: map(unit, bedroomEdge, 1.9), w: 0.8, horizontal: false, swing: -1 });
  }

  // Concrete walls.
  const concrete: Wall[] = [
    wall(at(0, 0), at(W, 0)),
    wall(at(W, 0), at(W, D)),
    wall(at(0, D), at(W, D)),
    wall(at(0, 0), at(0, D)),
    wall(at(4, 0), at(4, D)),
    wall(at(12, 0), at(12, 6)),
    wall(at(20, 0), at(20, 6)),
    wall(at(12, 8), at(12, D)),
    wall(at(20, 8), at(20, D)),
    wall(at(4, 6), at(W, 6)),
    wall(at(4, 8), at(W, 8)),
  ];

  // Partitions: per apartment the bedroom (east side and south side) and the bathroom (east side), plus the core.
  const light: Wall[] = [wall(at(0, 7), at(4, 7))];
  for (const unit of units) {
    light.push(wall(map(unit, 0, 3.4), map(unit, bedroomEdge, 3.4)));
    light.push(wall(map(unit, bedroomEdge, 0), map(unit, bedroomEdge, 3.4)));
    light.push(wall(map(unit, 2.6, 3.4), map(unit, 2.6, 6)));
  }

  // Fixtures: shower, toilet and basin in each bathroom, one kitchen sink. Rev. B drops the sink of the two east apartments.
  const fixtures: Fixture[] = [];
  for (const unit of units) {
    fixtures.push({ kind: 'shower', c: map(unit, 0.6, 4.0) });
    fixtures.push({ kind: 'wc', c: map(unit, 0.6, 5.5) });
    fixtures.push({ kind: 'basin', c: map(unit, 1.8, 5.6) });
    if (!(revB && unit.x0 === 20)) fixtures.push({ kind: 'sink', c: map(unit, 6.8, 5.7) });
  }

  // Columns at the corners and where the concrete walls meet the facades.
  const columns: Pt[] = [0, 4, 12, 20, 28].flatMap((x) => [at(x, 0), at(x, D)]);
  if (revB) columns.push(at(16, 0));

  const labels: RoomLabel[] = [
    { text: 'ESCALERA', c: at(2, 5.8), size: 46 },
    { text: 'HALL', c: at(2, 12.4), size: 46 },
    { text: 'ASCENSOR', c: at(2, 10.9), size: 38 },
    { text: 'CIRCULACIÓN', c: at(16, 7.15), size: 46 },
  ];
  const numbers = ['101', '102', '103', '104', '105', '106'];
  units.forEach((unit, i) => {
    labels.push({ text: `DEPTO. ${numbers[i]}`, c: map(unit, 6.3, 1.4), size: 34 });
    labels.push({ text: 'DORM.', c: map(unit, 1.7, 1.6), size: 40 });
    labels.push({ text: 'LIVING-COCINA', c: map(unit, 5.9, unit.south ? 3.9 : 4.0), size: 40 });
  });

  const elevator = revB ? rect(0.9, 7.8, 3.1, 10.2) : rect(1.0, 8.0, 2.8, 10.0);

  return {
    walls: concrete.flatMap((w) => cut(w, doors)),
    partitions: light.flatMap((w) => cut(w, doors)),
    columns,
    doors,
    fixtures,
    slab: rect(0, 0, W, D),
    slabBackouts: sheet === 'foundations' ? [] : [rect(0.9, 0.9, 3.1, 5.1), elevator],
    raft: rect(-0.5, -0.5, W + 0.5, D + 0.5),
    labels,
    chainX: [0, 4, 12, 20, 28],
    chainY: [0, 6, 8, 14],
  };
}

export const pieceLength = (p: Piece): number => Math.hypot(p.b[0] - p.a[0], p.b[1] - p.a[1]);
