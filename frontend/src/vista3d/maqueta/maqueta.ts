/**
 * Printable model (maqueta) of one sheet, from the same solids the 3D view and the IFC export use (`liftSheet`).
 * Nothing is modeled again: each solid becomes one closed shell, scaled to millimeters, and a base plate goes under
 * the footprint. The shells overlap where walls meet slabs; the slicer joins them, so no boolean union is done here.
 */
import type { Solid } from '../geometry';
import { boxShell, mergeShells, prismShell, wallShell, type P2, type Shell } from './mesh';

/** Standard drawing scales, from the largest model to the smallest. Each is the denominator of 1:N. */
export const SCALES = [50, 75, 100, 150, 200, 250, 500] as const;
/** Print bed of the target printers, in mm, and the margin kept free on each side of it. */
export const BED_MM = 250;
export const BED_MARGIN_MM = 5;
/** Thinnest wall or slab that prints reliably, in mm of the model. */
export const MIN_THICKNESS_MM = 1.2;
/** Base plate: thickness and how far it extends past the footprint on each side, in mm. */
export const PLATE_MM = 3;
export const PLATE_MARGIN_MM = 3;

/** Largest side the plate may have. */
const MAX_PLATE_MM = BED_MM - 2 * BED_MARGIN_MM;

/** Side of the plate for a footprint side of `meters` at 1:`denominator`. */
export const plateSide = (meters: number, denominator: number) => (meters * 1000) / denominator + 2 * PLATE_MARGIN_MM;

/**
 * The largest standard scale for which a footprint of `widthM` x `depthM` meters, plus the base, fits the bed.
 * `null` when not even the smallest scale fits.
 */
export function chooseScale(widthM: number, depthM: number): number | null {
  const side = Math.max(widthM, depthM);
  return SCALES.find((denominator) => plateSide(side, denominator) <= MAX_PLATE_MM) ?? null;
}

/**
 * Whether the solid goes into the model: markers and flat footprints are not pieces, they have no volume. Of the closed
 * model (`closeLift`), the glass of a window and the leaf of a door stay out, so windows and doorways print open, as in
 * a scale model; sills and lintels print. A wall fully cut by a window has nothing left to print.
 */
export function isPrintable(solid: Solid): boolean {
  if (solid.flags.includes('marker') || solid.flags.includes('flat')) return false;
  if (solid.role === 'glass' || solid.role === 'door') return false;
  switch (solid.kind) {
    case 'wall':
      return solid.height > 0 && solid.thickness > 0 && (solid.display ?? solid).length > 0;
    case 'slab':
      return solid.thickness > 0 && solid.area > 0;
    case 'box':
      return solid.height > 0 && solid.width > 0 && solid.depth > 0;
  }
}

export type Maqueta = {
  /** Denominator of the scale: 100 means 1:100. */
  denominator: number;
  /** One closed shell per piece, then the base plate, in mm, standing on Z = 0. */
  shells: Shell[];
  /** All shells as one mesh. */
  mesh: Shell;
  /** Size of the whole model, base included, in mm. */
  size: { x: number; y: number; z: number };
  /** Pieces in the model (the base not counted). */
  pieces: number;
  /** Pieces made thicker to reach the minimum. */
  thickened: number;
  /** Pieces that could not become a closed shell and were left out. */
  skipped: number;
  triangles: number;
};

type Built = Omit<Maqueta, 'denominator' | 'mesh' | 'size' | 'triangles'> & { footprint: { w: number; d: number } };

/** The pieces at one scale, in mm and with the plan's Y mirrored (the sheet's Y goes down, the model's goes up). */
function piecesAt(solids: Solid[], denominator: number): { shells: Shell[]; thickened: number; skipped: number } {
  const k = 1000 / denominator;
  const at = (p: P2): P2 => ({ x: p.x * k, y: -p.y * k });
  const shells: Shell[] = [];
  let thickened = 0;
  let skipped = 0;
  const take = (shell: Shell | null) => {
    if (shell) shells.push(shell);
    else skipped += 1;
  };
  const grow = (mm: number) => {
    if (mm >= MIN_THICKNESS_MM) return mm;
    thickened += 1;
    return MIN_THICKNESS_MM;
  };

  for (const solid of solids) {
    if (solid.kind === 'wall') {
      // As drawn: corners closed and windows cut out (`display`), never the measured ends when they differ.
      const { a, b } = solid.display ?? solid;
      take(wallShell(at(a), at(b), grow(solid.thickness * k), solid.base * k, (solid.base + solid.height) * k));
    } else if (solid.kind === 'slab') {
      const top = (solid.base + solid.thickness) * k;
      const bottom = top - Math.max(solid.thickness * k, MIN_THICKNESS_MM);
      if (solid.thickness * k < MIN_THICKNESS_MM) thickened += 1;
      take(prismShell(solid.outline.map(at), solid.holes.map((ring) => ring.map(at)), bottom, top));
    } else {
      const center = at(solid.center);
      take(boxShell(center, grow(solid.width * k), grow(solid.depth * k), solid.base * k, (solid.base + solid.height) * k));
    }
  }
  return { shells, thickened, skipped };
}

function boundsXY(shells: Shell[]) {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const shell of shells) {
    for (let i = 0; i < shell.vertices.length; i += 3) {
      minX = Math.min(minX, shell.vertices[i]);
      maxX = Math.max(maxX, shell.vertices[i]);
      minY = Math.min(minY, shell.vertices[i + 1]);
      maxY = Math.max(maxY, shell.vertices[i + 1]);
    }
  }
  return { minX, maxX, minY, maxY };
}

function buildAt(solids: Solid[], denominator: number): Built | null {
  const { shells, thickened, skipped } = piecesAt(solids, denominator);
  if (shells.length === 0) return null;
  const b = boundsXY(shells);
  return { shells, thickened, skipped, pieces: shells.length, footprint: { w: b.maxX - b.minX, d: b.maxY - b.minY } };
}

/**
 * Builds the model of the printable solids, or `null` when there is none. The scale is the largest standard one that
 * fits the bed, base included (checked on the model after thickening, which can widen it a little). The model stands
 * on a plate whose top face is Z = `PLATE_MM`: the lowest piece rests on it, whatever its own base was.
 */
export function buildMaqueta(solids: Solid[]): Maqueta | null {
  const printable = solids.filter(isPrintable);
  if (printable.length === 0) return null;

  const first = buildAt(printable, SCALES[0]);
  if (!first) return null;
  // The footprint in meters (the model at 1:50 is 20 mm per m), to start from the right scale instead of building all.
  const mmPerMeter = 1000 / SCALES[0];
  const guess = chooseScale(first.footprint.w / mmPerMeter, first.footprint.d / mmPerMeter);
  if (guess === null) return null;

  for (const denominator of SCALES.filter((value) => value >= guess)) {
    const built = denominator === SCALES[0] ? first : buildAt(printable, denominator);
    if (!built || Math.max(built.footprint.w, built.footprint.d) + 2 * PLATE_MARGIN_MM > MAX_PLATE_MM) continue;
    return finish(built, denominator);
  }
  return null;
}

function finish(built: Built, denominator: number): Maqueta {
  const { shells } = built;
  const b = boundsXY(shells);
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const shell of shells) {
    for (let i = 2; i < shell.vertices.length; i += 3) {
      minZ = Math.min(minZ, shell.vertices[i]);
      maxZ = Math.max(maxZ, shell.vertices[i]);
    }
  }
  // The lowest piece rests on the plate (Z = PLATE_MM).
  const lift = PLATE_MM - minZ;
  for (const shell of shells) {
    for (let i = 2; i < shell.vertices.length; i += 3) shell.vertices[i] += lift;
  }
  const plate = prismShell(
    [
      { x: b.minX - PLATE_MARGIN_MM, y: b.minY - PLATE_MARGIN_MM },
      { x: b.maxX + PLATE_MARGIN_MM, y: b.minY - PLATE_MARGIN_MM },
      { x: b.maxX + PLATE_MARGIN_MM, y: b.maxY + PLATE_MARGIN_MM },
      { x: b.minX - PLATE_MARGIN_MM, y: b.maxY + PLATE_MARGIN_MM },
    ],
    [],
    0,
    PLATE_MM,
  ) as Shell;
  const all = [...shells, plate];
  const mesh = mergeShells(all);
  return {
    denominator,
    shells: all,
    mesh,
    size: { x: b.maxX - b.minX + 2 * PLATE_MARGIN_MM, y: b.maxY - b.minY + 2 * PLATE_MARGIN_MM, z: maxZ - minZ + PLATE_MM },
    pieces: built.pieces,
    thickened: built.thickened,
    skipped: built.skipped,
    triangles: mesh.triangles.length / 3,
  };
}

export const scaleLabel = (denominator: number) => `1:${denominator}`;
