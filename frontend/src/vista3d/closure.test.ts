import { describe, expect, it } from 'vitest';
import { closeLift, DOOR_HEIGHT_M, isMeasuredPiece, partidaRole } from './closure';
import { CONDITIONS, makeCondition, makePage, makeShape, PILAR, PILAR_SHAPE, RADIER, RADIER_SHAPE } from './fixtures';
import { liftSheet, type BoxSolid, type Solid, type WallSolid } from './geometry';

/** The test sheet is 25,4 x 20,32 m: a point in meters, as the 0..1 coordinates of a shape. */
const pt = (x: number, y: number) => ({ x: x / 25.4, y: y / 20.32 });
const line = (id: string, conditionId: string, ...points: Array<[number, number]>) =>
  makeShape({ id, condition_id: conditionId, type: 'line', points: points.map(([x, y]) => pt(x, y)) });
const count = (id: string, conditionId: string, x: number, y: number) => makeShape({ id, condition_id: conditionId, type: 'countItem', points: [pt(x, y)] });

/** Wall of 2,54 m by 15,24 cm; windows and doors take no height of their own here, as in the real partidas. */
const MURO = makeCondition({ id: 'c-m', kind: 'linear', name: 'Tabique o muro interior', height_in: 100, width_in: 6 });
const VENTANA = makeCondition({ id: 'c-v', kind: 'linear', name: 'Ventanas', height_in: 47.2441 });
const PUERTA = makeCondition({ id: 'c-p', kind: 'count', name: 'Puertas', height_in: 78.74, width_in: 35.43 });
const ALL = [MURO, VENTANA, PUERTA];
const WALL_H = 100 * 0.0254;
const WALL_T = 6 * 0.0254;

const close = (shapes: ReturnType<typeof makeShape>[], conditions = ALL) => closeLift(liftSheet(makePage(), shapes, conditions), conditions);
const walls = (solids: Solid[]) => solids.filter((solid): solid is WallSolid => solid.kind === 'wall');
const ends = (wall: WallSolid) => wall.display ?? wall;

/** Is the point of the wall plane (meters along the line y = `y`, height `z`) inside some drawn solid of the walls row? */
function covered(solids: Solid[], x: number, y: number, z: number): boolean {
  return walls(solids).some((wall) => {
    if (wall.role === 'glass') return z >= wall.base && z <= wall.base + wall.height && Math.abs(y - wall.a.y) <= 0.05 && x >= Math.min(wall.a.x, wall.b.x) && x <= Math.max(wall.a.x, wall.b.x);
    const { a, b } = ends(wall);
    return (
      z >= wall.base - 1e-9 &&
      z <= wall.base + wall.height + 1e-9 &&
      Math.abs(y - a.y) <= wall.thickness / 2 + 1e-9 &&
      x >= Math.min(a.x, b.x) - 1e-9 &&
      x <= Math.max(a.x, b.x) + 1e-9
    );
  });
}

describe('partidaRole', () => {
  it('reads the role from the name, with no regard to case or accents', () => {
    expect(partidaRole('VENTANAS')).toBe('ventana');
    expect(partidaRole('Ventanal fijo')).toBe('ventana');
    expect(partidaRole('Puertas')).toBe('puerta');
    expect(partidaRole('Portón de acceso')).toBe('puerta');
    expect(partidaRole('Muro exterior')).toBe('muro');
    expect(partidaRole('Tabique o muro interior')).toBe('muro');
    expect(partidaRole('Medianero')).toBe('muro');
    expect(partidaRole('Losa o radier')).toBe('losa');
    expect(partidaRole('Piso')).toBe('losa');
    expect(partidaRole('Cubierta')).toBe('techo');
    expect(partidaRole('Techumbre metálica')).toBe('techo');
    expect(partidaRole('Pilar')).toBeNull();
  });
});

describe('closeLift: windows', () => {
  // Wall, window drawn on the line of the cut (a hair off its axis), wall.
  const shapes = [line('wa', 'c-m', [1, 5], [3, 5]), line('win', 'c-v', [3, 5.03], [4.2, 5.03]), line('wb', 'c-m', [4.2, 5], [6, 5])];

  it('makes one continuous wall with no hole from the floor to the wall height', () => {
    const { solids } = close(shapes);
    for (let x = 1.05; x <= 5.95; x += 0.05) {
      for (let z = 0.02; z < WALL_H; z += 0.1) expect(covered(solids, x, 5, z), `x ${x.toFixed(2)} z ${z.toFixed(2)}`).toBe(true);
    }
  });

  it('draws a sill, a translucent glass and a lintel with the thickness and height of the wall', () => {
    const { solids } = close(shapes);
    const pieces = walls(solids).filter((wall) => wall.conditionId === 'c-v');
    const byRole = Object.fromEntries(pieces.map((wall) => [wall.role, wall]));
    expect(Object.keys(byRole).sort()).toEqual(['glass', 'lintel', 'sill']);
    expect([byRole.sill.base, byRole.sill.height]).toEqual([0, 0.9]);
    expect(byRole.glass.base).toBeCloseTo(0.9, 9);
    expect(byRole.glass.height).toBeCloseTo(1.2, 9);
    expect(byRole.glass.thickness).toBe(0.02);
    expect(byRole.lintel.base).toBeCloseTo(2.1, 9);
    expect(byRole.lintel.height).toBeCloseTo(WALL_H - 2.1, 9);
    expect(byRole.sill.thickness).toBeCloseTo(WALL_T, 9);
    expect(byRole.lintel.thickness).toBeCloseTo(WALL_T, 9);
    expect(byRole.sill.hostId).toBe('c-m');
    expect(byRole.lintel.hostId).toBe('c-m');
  });

  it('takes 15 cm and 2,4 m when there is no wall near', () => {
    const { solids } = close([line('win', 'c-v', [10, 10], [11, 10])]);
    const pieces = walls(solids);
    expect(pieces.find((wall) => wall.role === 'sill')?.thickness).toBe(0.15);
    const lintel = pieces.find((wall) => wall.role === 'lintel');
    expect(lintel?.base).toBeCloseTo(2.1, 9);
    expect((lintel?.base ?? 0) + (lintel?.height ?? 0)).toBeCloseTo(2.4, 9);
  });

  it('cuts the wall under a window drawn over it, so the window does not hide inside the wall', () => {
    const { solids } = close([line('wa', 'c-m', [1, 5], [6, 5]), line('win', 'c-v', [3, 5.02], [4.2, 5.02])]);
    const wallsOfRow = walls(solids).filter((wall) => wall.conditionId === 'c-m');
    expect(wallsOfRow).toHaveLength(2);
    // The window span has no wall of the partida: the sill, glass and lintel stand there.
    expect(covered(wallsOfRow, 3.6, 5, 1)).toBe(false);
    expect(covered(solids, 3.6, 5, 1)).toBe(true);
    // The first half keeps the measured id; the second is an extra piece.
    expect(wallsOfRow.map((wall) => wall.role)).toEqual([undefined, 'split']);
  });
});

describe('closeLift: doors', () => {
  const gapShapes = [line('wa', 'c-m', [1, 5], [3, 5]), line('wb', 'c-m', [3.9, 5], [6, 5])];

  it('projects a count door from inside the room onto the opening and leaves a lintel', () => {
    const { solids } = close([...gapShapes, count('door', 'c-p', 3.4, 4.4)]);
    // No box or marker floating in the room.
    expect(solids.filter((solid) => solid.kind === 'box')).toHaveLength(0);
    const leaf = walls(solids).find((wall) => wall.role === 'door');
    expect(leaf).toBeDefined();
    expect(leaf?.id).toBe('door');
    expect(leaf?.conditionId).toBe('c-p');
    expect([leaf?.base, leaf?.height, leaf?.thickness]).toEqual([0, 2, 0.04]);
    expect(leaf?.length).toBeCloseTo(0.9, 9);
    expect(leaf?.a.y).toBeCloseTo(5, 9);
    expect(leaf?.b.y).toBeCloseTo(5, 9);
    expect(Math.min(leaf?.a.x ?? 0, leaf?.b.x ?? 0)).toBeCloseTo(3, 9);
    expect(Math.max(leaf?.a.x ?? 0, leaf?.b.x ?? 0)).toBeCloseTo(3.9, 9);
    const lintel = walls(solids).find((wall) => wall.role === 'lintel');
    expect(lintel?.base).toBe(DOOR_HEIGHT_M);
    expect(lintel?.height).toBeCloseTo(WALL_H - DOOR_HEIGHT_M, 9);
    expect(lintel?.length).toBeCloseTo(0.9, 9);
    // The wall reads as closed: the leaf plus the lintel cover the opening up to the wall height.
    for (let z = 0.02; z < WALL_H; z += 0.1) expect(covered(solids, 3.45, 5, z), `z ${z.toFixed(2)}`).toBe(true);
  });

  it('uses the width of the opening when it is not 0,9 m', () => {
    const { solids } = close([line('wa', 'c-m', [1, 5], [3, 5]), line('wb', 'c-m', [3.7, 5], [6, 5]), count('door', 'c-p', 3.35, 4.6)]);
    expect(walls(solids).find((wall) => wall.role === 'door')?.length).toBeCloseTo(0.7, 9);
  });

  it('keeps the marker when no wall is within 1,5 m', () => {
    const { solids } = close([...gapShapes, count('door', 'c-p', 12, 12)]);
    const marker = solids.find((solid): solid is BoxSolid => solid.kind === 'box');
    expect(marker?.id).toBe('door');
    expect(walls(solids).some((wall) => wall.role === 'door')).toBe(false);
  });

  it('sets the door in the nearest wall when there is no opening', () => {
    const { solids } = close([line('wa', 'c-m', [1, 5], [6, 5]), count('door', 'c-p', 3.4, 4.5)]);
    const leaf = walls(solids).find((wall) => wall.role === 'door');
    expect(leaf?.length).toBeCloseTo(0.9, 9);
    expect(leaf?.a.y).toBeCloseTo(5, 9);
    expect(leaf?.thickness).toBeGreaterThan(WALL_T);
    expect(solids.some((solid) => solid.kind === 'box')).toBe(false);
  });

  it('puts a lintel over an empty opening of 1,2 m or less, and nothing over a wider one', () => {
    const narrow = close(gapShapes);
    const lintel = walls(narrow.solids).find((wall) => wall.role === 'lintel');
    expect(lintel?.base).toBe(2);
    expect(lintel?.length).toBeCloseTo(0.9, 9);
    const wide = close([line('wa', 'c-m', [1, 5], [3, 5]), line('wb', 'c-m', [4.5, 5], [6, 5])]);
    expect(walls(wide.solids).some((wall) => wall.role === 'lintel')).toBe(false);
  });

  it('does not put a lintel of its own where a window already closes the opening', () => {
    const { solids } = close([line('wa', 'c-m', [1, 5], [3, 5]), line('win', 'c-v', [2.98, 5.03], [3.92, 5.03]), line('wb', 'c-m', [3.9, 5], [6, 5])]);
    expect(walls(solids).filter((wall) => wall.role === 'lintel')).toHaveLength(1);
  });
});

describe('closeLift: one lintel per opening', () => {
  // A window drawn over the end of its wall: its end is 1 cm from the wall end, so the opening to the next wall is found from two ends.
  const beside = [line('wa', 'c-m', [1, 5], [3, 5]), line('win', 'c-v', [2, 5.03], [3.01, 5.03]), line('wb', 'c-m', [3.8, 5], [6, 5])];

  it('gives the door of that opening its lintel and no second one for the empty opening', () => {
    const { solids } = close([...beside, count('door', 'c-p', 3.4, 4.5)]);
    const lintels = walls(solids).filter((wall) => wall.role === 'lintel' && wall.conditionId !== 'c-v');
    expect(lintels).toHaveLength(1);
    expect(lintels[0].conditionId).toBe('c-p');
  });

  it('gives that opening a single lintel when it has no door', () => {
    const { solids } = close(beside);
    const lintels = walls(solids).filter((wall) => wall.role === 'lintel' && wall.conditionId !== 'c-v');
    expect(lintels).toHaveLength(1);
    expect(lintels[0].conditionId).toBe('c-m');
  });
});

describe('closeLift: a door in line with a wall, past its end', () => {
  // The neighbor wall was taken out: the door point is on the line of the wall, 0.45 m before it starts.
  const shapes = [line('tab', 'c-m', [4, 5], [6, 5]), count('door', 'c-p', 3.55, 5)];

  it('does not set the leaf over the wall: it stands clear of the wall end, with a lintel', () => {
    const { solids } = close(shapes);
    const leaf = walls(solids).find((wall) => wall.role === 'door');
    const lintel = walls(solids).find((wall) => wall.role === 'lintel');
    expect(leaf?.length).toBeCloseTo(0.9, 9);
    expect(Math.max(leaf?.a.x ?? 99, leaf?.b.x ?? 99)).toBeLessThanOrEqual(4 + 1e-9);
    expect(Math.abs((((leaf?.a.x ?? 0) + (leaf?.b.x ?? 0)) / 2) - 3.55)).toBeLessThanOrEqual(0.1);
    expect(leaf?.thickness).toBe(0.04);
    expect(lintel?.base).toBe(DOOR_HEIGHT_M);
    expect(lintel?.conditionId).toBe('c-p');
  });

  it('still sets it in the wall when the point is over the wall', () => {
    const { solids } = close([line('tab', 'c-m', [4, 5], [6, 5]), count('door', 'c-p', 4.8, 4.8)]);
    const leaf = walls(solids).find((wall) => wall.role === 'door');
    expect(Math.min(leaf?.a.x ?? 0, leaf?.b.x ?? 0)).toBeGreaterThanOrEqual(4 - 1e-9);
    expect(leaf?.thickness).toBeGreaterThan(WALL_T);
  });
});

describe('closeLift: corners and joints', () => {
  const half = WALL_T / 2;

  it('closes an L corner: each wall reaches the far face of the other', () => {
    const { solids, bounds } = close([line('l', 'c-m', [1, 1], [4, 1], [4, 4])]);
    const [horizontal, vertical] = walls(solids);
    expect(ends(horizontal).b.x).toBeCloseTo(4 + half, 9);
    expect(ends(vertical).a.y).toBeCloseTo(1 - half, 9);
    // The outer corner of the L is covered, with no notch.
    expect(covered([horizontal], 4 + half - 0.001, 1, 1)).toBe(true);
    expect(covered([vertical], 4, 1 - half + 0.001, 1)).toBe(true);
    // And the box of the model grew with it.
    expect(bounds?.maxX).toBeCloseTo(4 + half + half, 9);
  });

  it('closes a T joint where a wall stops a little short of another', () => {
    const { solids } = close([line('main', 'c-m', [1, 5], [6, 5]), line('stub', 'c-m', [3, 2], [3, 4.9])]);
    const stub = walls(solids).find((wall) => wall.id === 'stub:0');
    // It ended 10 cm before the axis: it now reaches the axis and half the thickness more.
    expect(ends(stub as WallSolid).b.y).toBeCloseTo(5 + half, 9);
  });

  it('never lengthens a wall more than 30 cm', () => {
    const { solids } = close([line('main', 'c-m', [1, 5], [6, 5]), line('stub', 'c-m', [3, 2], [3, 4.72])]);
    const stub = walls(solids).find((wall) => wall.id === 'stub:0') as WallSolid;
    expect(ends(stub).b.y - stub.b.y).toBeLessThanOrEqual(0.3 + 1e-9);
    expect(ends(stub).b.y - stub.b.y).toBeGreaterThan(0);
  });

  it('leaves alone a wall that ends far from any other', () => {
    const { solids } = close([line('main', 'c-m', [1, 5], [6, 5]), line('stub', 'c-m', [3, 2], [3, 4.5])]);
    const stub = walls(solids).find((wall) => wall.id === 'stub:0') as WallSolid;
    expect(stub.display).toBeUndefined();
  });

  it('joins two collinear ends that a hair of measure left apart', () => {
    const { solids } = close([line('wa', 'c-m', [1, 5], [3, 5]), line('wb', 'c-m', [3.2, 5], [6, 5])]);
    const [first, second] = walls(solids);
    expect(ends(first).b.x).toBeCloseTo(3.1, 9);
    expect(ends(second).a.x).toBeCloseTo(3.1, 9);
  });
});

describe('closeLift: what stays as it was', () => {
  const shapes = [
    line('wa', 'c-m', [1, 5], [3, 5], [3, 8]),
    line('win', 'c-v', [3, 5.03], [4.2, 5.03]),
    line('wb', 'c-m', [4.2, 5], [6, 5]),
    count('door', 'c-p', 3.4, 4.4),
    count('door2', 'c-p', 15, 15),
    RADIER_SHAPE,
    PILAR_SHAPE,
  ];
  const conditions = [...ALL, RADIER, PILAR];

  it('keeps the totals of the panel: pieces per partida and measured lengths', () => {
    const lift = liftSheet(makePage(), shapes, conditions);
    const closed = closeLift(lift, conditions);
    const totals = (solids: Solid[]) => {
      const byCondition = new Map<string, { pieces: number; length: number; area: number }>();
      for (const solid of solids.filter(isMeasuredPiece)) {
        const entry = byCondition.get(solid.conditionId) ?? { pieces: 0, length: 0, area: 0 };
        entry.pieces += 1;
        if (solid.kind === 'wall') entry.length += solid.length;
        if (solid.kind === 'slab') entry.area += solid.area;
        byCondition.set(solid.conditionId, entry);
      }
      return byCondition;
    };
    const before = totals(lift.solids);
    const after = totals(closed.solids);
    expect([...after.keys()].sort()).toEqual([...before.keys()].sort());
    for (const [id, entry] of before) {
      expect(after.get(id)?.pieces, id).toBe(entry.pieces);
      // The window and door pieces are drawn at their own length: the measured one is the wall's, the window's, the opening's.
      if (id === 'c-m' || id === 'c-v') expect(after.get(id)?.length, id).toBeCloseTo(entry.length, 9);
      expect(after.get(id)?.area, id).toBeCloseTo(entry.area, 9);
    }
  });

  it('keeps the measured ends and length of every wall that was lengthened or cut', () => {
    const lift = liftSheet(makePage(), shapes, conditions);
    const closed = closeLift(lift, conditions);
    for (const original of walls(lift.solids).filter((wall) => wall.conditionId === 'c-m')) {
      const kept = walls(closed.solids).find((wall) => wall.id === original.id);
      expect(kept?.a).toEqual(original.a);
      expect(kept?.b).toEqual(original.b);
      expect(kept?.length).toBe(original.length);
    }
  });

  it('returns slabs, other partidas and the sheet untouched, and keeps the pending list', () => {
    const lift = liftSheet(makePage(), shapes, conditions);
    const closed = closeLift(lift, conditions);
    expect(closed.solids.find((solid) => solid.kind === 'slab')).toBe(lift.solids.find((solid) => solid.kind === 'slab'));
    expect(closed.solids.find((solid) => solid.conditionId === 'c-pilar')).toBe(lift.solids.find((solid) => solid.conditionId === 'c-pilar'));
    expect(closed.sheet).toEqual(lift.sheet);
    expect(closed.pending).toEqual(lift.pending);
  });

  it('returns the lift as it came when nothing matches or the sheet has nothing to lift', () => {
    const plain = liftSheet(makePage(), [PILAR_SHAPE, RADIER_SHAPE], CONDITIONS);
    const odd = CONDITIONS.map((condition) => ({ ...condition, name: condition.id }));
    expect(closeLift(plain, odd)).toBe(plain);
    const empty = liftSheet(makePage({ scale: null }), shapes, conditions);
    expect(closeLift(empty, conditions)).toBe(empty);
  });

  it('does not close a wall drawn flat (it has no height)', () => {
    const flat = makeCondition({ id: 'c-m', kind: 'linear', name: 'Muro', width_in: 6 });
    const { solids } = close([line('wa', 'c-m', [1, 5], [3, 5], [3, 8])], [flat]);
    expect(walls(solids).every((wall) => wall.display === undefined)).toBe(true);
  });
});
