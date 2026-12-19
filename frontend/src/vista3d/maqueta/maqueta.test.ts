import { describe, expect, it } from 'vitest';
import { CONDITIONS, MURO, PILAR, PILAR_SHAPE, RADIER, RADIER_SHAPE, SHAPES, makePage } from '../fixtures';
import { liftSheet, type BoxSolid, type SlabSolid, type Solid, type WallSolid } from '../geometry';
import { build3mf, buildStl, crc32 } from './formats';
import { BED_MM, MIN_THICKNESS_MM, PLATE_MM, SCALES, buildMaqueta, chooseScale, isPrintable, plateSide } from './maqueta';
import { boxShell, mergeShells, openEdges, prismShell, shellVolume, wallShell } from './mesh';

const base = { shapeId: 's', conditionId: 'c', base: 0, flags: [] };
const wall = (ax: number, ay: number, bx: number, by: number, height = 3, thickness = 0.15): WallSolid => ({
  ...base,
  id: `w${ax}${ay}${bx}${by}`,
  kind: 'wall',
  a: { x: ax, y: ay },
  b: { x: bx, y: by },
  length: Math.hypot(bx - ax, by - ay),
  height,
  thickness,
});
const slab = (w: number, d: number, holes: SlabSolid['holes'] = [], thickness = 0.2): SlabSolid => ({
  ...base,
  id: 'slab',
  kind: 'slab',
  outline: [
    { x: 0, y: 0 },
    { x: w, y: 0 },
    { x: w, y: d },
    { x: 0, y: d },
  ],
  holes,
  thickness,
  area: w * d,
});
const hole = [
  { x: 2, y: 2 },
  { x: 4, y: 2 },
  { x: 4, y: 3 },
  { x: 2, y: 3 },
];

describe('closed shells', () => {
  it('a wall is closed, oriented outward and has the volume of its box', () => {
    const shell = wallShell({ x: 0, y: 0 }, { x: 10, y: 5 }, 2, 0, 30) as NonNullable<ReturnType<typeof wallShell>>;
    expect(openEdges(shell)).toBe(0);
    expect(shellVolume(shell)).toBeCloseTo(Math.hypot(10, 5) * 2 * 30, 6);
  });

  it('a box is closed and has positive volume', () => {
    const shell = boxShell({ x: 5, y: 5 }, 4, 6, 1, 10) as NonNullable<ReturnType<typeof boxShell>>;
    expect(openEdges(shell)).toBe(0);
    expect(shellVolume(shell)).toBeCloseTo(4 * 6 * 9, 6);
  });

  it('a slab with a hole is closed, outward, and loses the volume of the hole whatever the ring direction', () => {
    const outline = [
      { x: 0, y: 0 },
      { x: 60, y: 0 },
      { x: 60, y: 40 },
      { x: 0, y: 40 },
    ];
    const ccwHole = [
      { x: 10, y: 10 },
      { x: 20, y: 10 },
      { x: 20, y: 20 },
      { x: 10, y: 20 },
    ];
    for (const ring of [ccwHole, [...ccwHole].reverse()]) {
      const shell = prismShell(outline, [ring], 0, 2) as NonNullable<ReturnType<typeof prismShell>>;
      expect(openEdges(shell)).toBe(0);
      expect(shellVolume(shell)).toBeCloseTo((60 * 40 - 100) * 2, 6);
    }
    // The outline given clockwise is fixed too.
    const cw = prismShell([...outline].reverse(), [], 0, 2) as NonNullable<ReturnType<typeof prismShell>>;
    expect(shellVolume(cw)).toBeCloseTo(60 * 40 * 2, 6);
  });

  it('keeps collinear vertices out of the cap so the sides and the cap agree', () => {
    const shell = prismShell(
      [
        { x: 0, y: 0 },
        { x: 5, y: 0 },
        { x: 10, y: 0 },
        { x: 10, y: 10 },
        { x: 0, y: 10 },
      ],
      [],
      0,
      1,
    ) as NonNullable<ReturnType<typeof prismShell>>;
    expect(openEdges(shell)).toBe(0);
    expect(shellVolume(shell)).toBeCloseTo(100, 6);
  });

  it('a concave slab (L shape) closes', () => {
    const shell = prismShell(
      [
        { x: 0, y: 0 },
        { x: 20, y: 0 },
        { x: 20, y: 10 },
        { x: 10, y: 10 },
        { x: 10, y: 20 },
        { x: 0, y: 20 },
      ],
      [],
      0,
      1,
    ) as NonNullable<ReturnType<typeof prismShell>>;
    expect(openEdges(shell)).toBe(0);
    expect(shellVolume(shell)).toBeCloseTo(300, 6);
  });

  it('refuses a degenerate shape instead of exporting a crack', () => {
    expect(wallShell({ x: 1, y: 1 }, { x: 1, y: 1 }, 2, 0, 5)).toBeNull();
    expect(prismShell([{ x: 0, y: 0 }, { x: 1, y: 1 }, { x: 2, y: 2 }], [], 0, 1)).toBeNull();
    expect(boxShell({ x: 0, y: 0 }, 2, 2, 3, 3)).toBeNull();
  });
});

describe('scale', () => {
  it('uses 1:50 for a 9 x 6 m plan (180 mm plus the base)', () => {
    expect(chooseScale(9, 6)).toBe(50);
    expect(plateSide(9, 50)).toBe(186);
  });

  it('uses 1:150 for a 30 m plan', () => {
    expect(chooseScale(30, 12)).toBe(150);
  });

  it('takes the larger side and the edges of the standard list', () => {
    expect(chooseScale(6, 9)).toBe(50);
    expect(chooseScale(11.7, 4)).toBe(50); // 234 + 6 = 240
    expect(chooseScale(11.8, 4)).toBe(75);
    expect(chooseScale(58, 20)).toBe(250);
    expect(chooseScale(117, 20)).toBe(500);
    expect(chooseScale(118, 20)).toBeNull();
    expect(SCALES[0]).toBe(50);
  });

  it('builds the model at that scale, inside the bed with its margin', () => {
    const maqueta = buildMaqueta([wall(0, 0, 9, 0), wall(9, 0, 9, 6), wall(9, 6, 0, 6), wall(0, 6, 0, 0)]) as NonNullable<ReturnType<typeof buildMaqueta>>;
    expect(maqueta.denominator).toBe(50);
    expect(maqueta.size.x).toBeLessThanOrEqual(BED_MM - 10);
    expect(maqueta.size.x).toBeCloseTo(9000 / 50 + 0.15 * 20 + 6, 6);
  });

  it('a 30 m plan lands at 1:150', () => {
    const maqueta = buildMaqueta([wall(0, 0, 30, 0), wall(30, 0, 30, 10)]) as NonNullable<ReturnType<typeof buildMaqueta>>;
    expect(maqueta.denominator).toBe(150);
  });

  it('gives up (null) when the plan does not fit even at 1:500', () => {
    expect(buildMaqueta([wall(0, 0, 150, 0)])).toBeNull();
  });
});

describe('thickening', () => {
  it('a 0,15 m wall at 1:200 is 1,2 mm thick', () => {
    // Plan 40 m long, so the scale is 1:200 and 0,15 m is 0,75 mm.
    const maqueta = buildMaqueta([wall(0, 0, 40, 0, 3, 0.15)]) as NonNullable<ReturnType<typeof buildMaqueta>>;
    expect(maqueta.denominator).toBe(200);
    expect(maqueta.thickened).toBe(1);
    const piece = maqueta.shells[0];
    const ys = piece.vertices.filter((_, i) => i % 3 === 1);
    expect(Math.max(...ys) - Math.min(...ys)).toBeCloseTo(MIN_THICKNESS_MM, 6);
    // Symmetric around the wall axis.
    expect(Math.max(...ys) + Math.min(...ys)).toBeCloseTo(0, 6);
  });

  it('keeps a wall that is already thick enough as it is', () => {
    const maqueta = buildMaqueta([wall(0, 0, 9, 0, 3, 0.3)]) as NonNullable<ReturnType<typeof buildMaqueta>>;
    expect(maqueta.thickened).toBe(0);
    const ys = maqueta.shells[0].vertices.filter((_, i) => i % 3 === 1);
    expect(Math.max(...ys) - Math.min(...ys)).toBeCloseTo(0.3 * 20, 6);
  });

  it('a thin slab grows down from its top face', () => {
    const maqueta = buildMaqueta([slab(40, 20, [], 0.1)]) as NonNullable<ReturnType<typeof buildMaqueta>>;
    expect(maqueta.thickened).toBe(1);
    const zs = maqueta.shells[0].vertices.filter((_, i) => i % 3 === 2);
    expect(Math.max(...zs) - Math.min(...zs)).toBeCloseTo(MIN_THICKNESS_MM, 6);
    // The lowest piece rests on the plate.
    expect(Math.min(...zs)).toBeCloseTo(PLATE_MM, 6);
  });
});

describe('the whole model', () => {
  const solids: Solid[] = [wall(0, 0, 9, 0), wall(9, 0, 9, 6), wall(9, 6, 0, 6), wall(0, 6, 0, 0), slab(9, 6, [hole])];
  const maqueta = buildMaqueta(solids) as NonNullable<ReturnType<typeof buildMaqueta>>;

  it('every shell is closed and has positive volume, base plate included', () => {
    expect(maqueta.shells).toHaveLength(solids.length + 1);
    for (const shell of maqueta.shells) {
      expect(openEdges(shell)).toBe(0);
      expect(shellVolume(shell)).toBeGreaterThan(0);
    }
    expect(openEdges(maqueta.mesh)).toBe(0);
    expect(shellVolume(maqueta.mesh)).toBeCloseTo(maqueta.shells.reduce((sum, shell) => sum + shellVolume(shell), 0), 4);
    expect(maqueta.triangles).toBe(maqueta.mesh.triangles.length / 3);
  });

  it('stands on a plate 3 mm thick, 3 mm wider than the footprint, with the lowest piece resting on it', () => {
    const plate = maqueta.shells[maqueta.shells.length - 1];
    const z = plate.vertices.filter((_, i) => i % 3 === 2);
    expect(Math.min(...z)).toBe(0);
    expect(Math.max(...z)).toBe(PLATE_MM);
    const pieces = mergeShells(maqueta.shells.slice(0, -1));
    expect(Math.min(...pieces.vertices.filter((_, i) => i % 3 === 2))).toBeCloseTo(PLATE_MM, 6);
  });

  it('mirrors the sheet Y so the plan is not flipped when seen from above', () => {
    // The wall along the top of the sheet (y = 0) ends up at the largest model Y.
    const top = maqueta.shells[0].vertices.filter((_, i) => i % 3 === 1);
    const bottom = maqueta.shells[2].vertices.filter((_, i) => i % 3 === 1);
    expect(Math.max(...top)).toBeGreaterThan(Math.max(...bottom));
  });

  it('leaves markers and flat solids out', () => {
    const marker: BoxSolid = { ...base, id: 'm', kind: 'box', center: { x: 1, y: 1 }, width: 0.4, depth: 0.4, height: 0.4, flags: ['marker'] };
    const flat: WallSolid = { ...wall(0, 0, 5, 0, 0), flags: ['flat'] };
    const flatSlab: SlabSolid = { ...slab(5, 5, [], 0), flags: ['flat'] };
    expect([marker, flat, flatSlab].some(isPrintable)).toBe(false);
    expect(buildMaqueta([marker, flat, flatSlab])).toBeNull();
    const withExtras = buildMaqueta([...solids, marker, flat, flatSlab]) as NonNullable<ReturnType<typeof buildMaqueta>>;
    expect(withExtras.pieces).toBe(solids.length);
  });

  it('lifts a base that is not zero onto the plate', () => {
    const high: WallSolid = { ...wall(0, 0, 9, 0), base: 3 };
    const m = buildMaqueta([high]) as NonNullable<ReturnType<typeof buildMaqueta>>;
    const z = m.shells[0].vertices.filter((_, i) => i % 3 === 2);
    expect(Math.min(...z)).toBeCloseTo(PLATE_MM, 6);
  });

  it('works on what liftSheet gives for the sheet of the fixtures (muro, radier con hueco, pilar)', () => {
    const lift = liftSheet(makePage(), SHAPES, CONDITIONS);
    const m = buildMaqueta(lift.solids) as NonNullable<ReturnType<typeof buildMaqueta>>;
    expect(m.pieces).toBe(lift.solids.length);
    expect(m.skipped).toBe(0);
    for (const shell of m.shells) expect(openEdges(shell)).toBe(0);
    expect(MURO.id).toBe('c-muro');
    expect([RADIER, PILAR, RADIER_SHAPE, PILAR_SHAPE].length).toBe(4);
  });
});

describe('closed model (closeLift)', () => {
  const xs = (shell: { vertices: number[] | Float32Array }) => Array.from(shell.vertices).filter((_, i) => i % 3 === 0);

  it('prints a wall as it is drawn, with its corner closed, not as it was measured', () => {
    const measured = wall(0, 0, 9, 0);
    const closed: WallSolid = { ...measured, display: { a: { x: -0.075, y: 0 }, b: { x: 9.075, y: 0 }, length: 9.15 } };
    const [shell] = (buildMaqueta([closed]) as NonNullable<ReturnType<typeof buildMaqueta>>).shells;
    const [plain] = (buildMaqueta([measured]) as NonNullable<ReturnType<typeof buildMaqueta>>).shells;
    const span = (values: number[]) => Math.max(...values) - Math.min(...values);
    expect(span(xs(shell)) - span(xs(plain))).toBeGreaterThan(0.5);
  });

  it('leaves the glass of a window and the leaf of a door out, and prints the sill and the lintel', () => {
    const sill: WallSolid = { ...wall(2, 0, 4, 0, 0.9), id: 'v', role: 'sill' };
    const glass: WallSolid = { ...wall(2, 0, 4, 0, 1.2, 0.02), id: 'v:glass', base: 0.9, role: 'glass' };
    const lintel: WallSolid = { ...wall(2, 0, 4, 0, 0.3), id: 'v:lintel', base: 2.1, role: 'lintel' };
    const leaf: WallSolid = { ...wall(5, 0, 6, 0, 2, 0.04), id: 'p', role: 'door' };
    expect([glass, leaf].some(isPrintable)).toBe(false);
    expect([sill, lintel].every(isPrintable)).toBe(true);
    const m = buildMaqueta([wall(0, 0, 9, 0), sill, glass, lintel, leaf]) as NonNullable<ReturnType<typeof buildMaqueta>>;
    expect(m.pieces).toBe(3);
  });

  it('skips a wall that a window cut away entirely', () => {
    const gone: WallSolid = { ...wall(0, 0, 2, 0), display: { a: { x: 0, y: 0 }, b: { x: 0, y: 0 }, length: 0 } };
    expect(isPrintable(gone)).toBe(false);
  });
});

describe('STL', () => {
  const maqueta = buildMaqueta([wall(0, 0, 9, 0), slab(9, 6, [hole])]) as NonNullable<ReturnType<typeof buildMaqueta>>;

  it('is 84 + 50 bytes per triangle, with the count and unit normals', () => {
    const stl = buildStl(maqueta.mesh);
    expect(stl.byteLength).toBe(84 + 50 * maqueta.triangles);
    const view = new DataView(stl.buffer);
    expect(view.getUint32(80, true)).toBe(maqueta.triangles);
    for (let i = 0; i < maqueta.triangles; i += 1) {
      const o = 84 + 50 * i;
      expect(Math.hypot(view.getFloat32(o, true), view.getFloat32(o + 4, true), view.getFloat32(o + 8, true))).toBeCloseTo(1, 4);
    }
  });
});

/** A reader of stored ZIPs, to check the writer: signatures, sizes and CRC of every entry. */
function readZip(zip: Uint8Array): Map<string, Uint8Array> {
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  const end = zip.length - 22;
  expect(view.getUint32(end, true)).toBe(0x06054b50);
  const count = view.getUint16(end + 10, true);
  let central = view.getUint32(end + 16, true);
  const files = new Map<string, Uint8Array>();
  for (let i = 0; i < count; i += 1) {
    expect(view.getUint32(central, true)).toBe(0x02014b50);
    const crc = view.getUint32(central + 16, true);
    const size = view.getUint32(central + 20, true);
    const nameLength = view.getUint16(central + 28, true);
    const local = view.getUint32(central + 42, true);
    const name = new TextDecoder().decode(zip.subarray(central + 46, central + 46 + nameLength));
    expect(view.getUint32(local, true)).toBe(0x04034b50);
    expect(view.getUint16(local + 8, true)).toBe(0); // stored
    const nameLocal = view.getUint16(local + 26, true);
    const data = zip.subarray(local + 30 + nameLocal, local + 30 + nameLocal + size);
    expect(crc32(data)).toBe(crc);
    expect(view.getUint32(local + 14, true)).toBe(crc);
    files.set(name, data);
    central += 46 + nameLength;
  }
  return files;
}

describe('3MF', () => {
  const maqueta = buildMaqueta([wall(0, 0, 9, 0), slab(9, 6, [hole])]) as NonNullable<ReturnType<typeof buildMaqueta>>;
  const files = readZip(build3mf(maqueta.mesh, 'Quinta & <Monroy>', new Date(2026, 11, 19, 10, 30, 0)));
  const text = (name: string) => new TextDecoder().decode(files.get(name));

  it('is a readable ZIP with the three parts of a package', () => {
    expect([...files.keys()]).toEqual(['[Content_Types].xml', '_rels/.rels', '3D/3dmodel.model']);
    expect(text('[Content_Types].xml')).toContain('application/vnd.ms-package.3dmanufacturing-3dmodel+xml');
    expect(text('_rels/.rels')).toContain('Target="/3D/3dmodel.model"');
  });

  it('has a model in millimeters with every vertex and triangle, and escapes the title', () => {
    const xml = text('3D/3dmodel.model');
    expect(xml).toContain('unit="millimeter"');
    expect(xml).toContain('Quinta &amp; &lt;Monroy&gt;');
    expect(xml.match(/<vertex /g)).toHaveLength(maqueta.mesh.vertices.length / 3);
    expect(xml.match(/<triangle /g)).toHaveLength(maqueta.triangles);
    expect(xml).toContain('<item objectid="1"/>');
  });

  it('crc32 matches the known value', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
  });
});
