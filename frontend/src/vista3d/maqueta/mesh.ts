/**
 * Closed shells for the printable model (maqueta). Everything here works in millimeters of the printed model, with
 * Z up and the plan seen from above (X to the right, Y up the page). It imports nothing from React.
 *
 * Every shell is a prism: a ring (with holes) extruded between two levels. Its triangles are CCW seen from outside
 * (normals point out), and every edge is shared by exactly two triangles, one in each direction.
 */
import { ShapeUtils, Vector2 } from 'three';

export type P2 = { x: number; y: number };

/** An indexed closed mesh: `vertices` is x, y, z flat; `triangles` is three vertex indices each. */
export type Shell = { vertices: number[]; triangles: number[] };

const DUP_MM = 1e-6;
const COLLINEAR = 1e-9;

/** Signed area of a ring: positive when it runs counterclockwise (Y up). */
export function signedArea(ring: P2[]): number {
  let sum = 0;
  for (let i = 0; i < ring.length; i += 1) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    sum += a.x * b.y - b.x * a.y;
  }
  return sum / 2;
}

/**
 * Drops repeated points and points on a straight run, so the cap triangulation uses exactly the vertices the side
 * walls use (a triangulator is free to skip collinear ones, which would leave a crack).
 */
export function cleanRing(ring: P2[]): P2[] {
  let out = ring.filter((p, i) => {
    const prev = ring[(i + ring.length - 1) % ring.length];
    return Math.hypot(p.x - prev.x, p.y - prev.y) > DUP_MM;
  });
  for (let pass = 0; pass < 4 && out.length >= 3; pass += 1) {
    const before = out.length;
    out = out.filter((p, i) => {
      const prev = out[(i + out.length - 1) % out.length];
      const next = out[(i + 1) % out.length];
      const ax = p.x - prev.x;
      const ay = p.y - prev.y;
      const bx = next.x - p.x;
      const by = next.y - p.y;
      const cross = ax * by - ay * bx;
      const dot = ax * bx + ay * by;
      return !(Math.abs(cross) <= COLLINEAR * Math.hypot(ax, ay) * Math.hypot(bx, by) && dot > 0);
    });
    if (out.length === before) break;
  }
  return out;
}

/**
 * The prism of `outline` (with `holes`) between `z0` and `z1`. Returns `null` when the ring is degenerate or the cap
 * cannot be triangulated whole (the caller counts it as skipped instead of exporting a crack).
 */
export function prismShell(outlineIn: P2[], holesIn: P2[][], z0: number, z1: number): Shell | null {
  if (!(z1 > z0)) return null;
  let outline = cleanRing(outlineIn);
  if (outline.length < 3 || Math.abs(signedArea(outline)) < 1e-9) return null;
  if (signedArea(outline) < 0) outline = outline.reverse();
  const holes: P2[][] = [];
  for (const hole of holesIn) {
    let ring = cleanRing(hole);
    if (ring.length < 3 || Math.abs(signedArea(ring)) < 1e-9) continue;
    if (signedArea(ring) > 0) ring = ring.reverse();
    holes.push(ring);
  }

  const rings = [outline, ...holes];
  const flat = rings.flat();
  const count = flat.length;

  // Cap faces as indices into `flat`, all counterclockwise seen from above.
  let cap: number[][];
  if (holes.length === 0 && outline.length === 4) {
    cap = [
      [0, 1, 2],
      [0, 2, 3],
    ];
  } else {
    cap = ShapeUtils.triangulateShape(
      outline.map((p) => new Vector2(p.x, p.y)),
      holes.map((ring) => ring.map((p) => new Vector2(p.x, p.y))),
    );
  }
  const faces = cap.map(([a, b, c]) => {
    const cross = (flat[b].x - flat[a].x) * (flat[c].y - flat[a].y) - (flat[b].y - flat[a].y) * (flat[c].x - flat[a].x);
    return cross >= 0 ? [a, b, c] : [a, c, b];
  });
  // The cap must cover the ring exactly: the area of its triangles is the area of the face.
  const capArea = faces.reduce((sum, [a, b, c]) => sum + ((flat[b].x - flat[a].x) * (flat[c].y - flat[a].y) - (flat[b].y - flat[a].y) * (flat[c].x - flat[a].x)) / 2, 0);
  const faceArea = signedArea(outline) + holes.reduce((sum, ring) => sum + signedArea(ring), 0);
  if (faces.length === 0 || Math.abs(capArea - faceArea) > 1e-6 * Math.max(1, Math.abs(faceArea))) return null;

  const vertices: number[] = [];
  for (const p of flat) vertices.push(p.x, p.y, z0);
  for (const p of flat) vertices.push(p.x, p.y, z1);

  const triangles: number[] = [];
  for (const [a, b, c] of faces) {
    triangles.push(a + count, b + count, c + count); // top, normal +Z
    triangles.push(a, c, b); // bottom, normal -Z
  }
  let start = 0;
  for (const ring of rings) {
    for (let i = 0; i < ring.length; i += 1) {
      const a = start + i;
      const b = start + ((i + 1) % ring.length);
      triangles.push(a, b, b + count, a, b + count, a + count);
    }
    start += ring.length;
  }
  return { vertices, triangles };
}

/** A straight wall: the box of a segment `a`-`b` with `thickness`, centered on the segment. */
export function wallShell(a: P2, b: P2, thickness: number, z0: number, z1: number): Shell | null {
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  if (length === 0 || !(thickness > 0)) return null;
  const nx = (-(b.y - a.y) / length) * (thickness / 2);
  const ny = ((b.x - a.x) / length) * (thickness / 2);
  return prismShell(
    [
      { x: a.x - nx, y: a.y - ny },
      { x: b.x - nx, y: b.y - ny },
      { x: b.x + nx, y: b.y + ny },
      { x: a.x + nx, y: a.y + ny },
    ],
    [],
    z0,
    z1,
  );
}

/** An axis-aligned box centered on `center`. */
export function boxShell(center: P2, width: number, depth: number, z0: number, z1: number): Shell | null {
  const hx = width / 2;
  const hy = depth / 2;
  return prismShell(
    [
      { x: center.x - hx, y: center.y - hy },
      { x: center.x + hx, y: center.y - hy },
      { x: center.x + hx, y: center.y + hy },
      { x: center.x - hx, y: center.y + hy },
    ],
    [],
    z0,
    z1,
  );
}

/** Volume of a shell (positive when the normals point out). */
export function shellVolume(shell: Shell): number {
  const v = shell.vertices;
  let sum = 0;
  for (let i = 0; i < shell.triangles.length; i += 3) {
    const a = shell.triangles[i] * 3;
    const b = shell.triangles[i + 1] * 3;
    const c = shell.triangles[i + 2] * 3;
    sum +=
      v[a] * (v[b + 1] * v[c + 2] - v[b + 2] * v[c + 1]) -
      v[a + 1] * (v[b] * v[c + 2] - v[b + 2] * v[c]) +
      v[a + 2] * (v[b] * v[c + 1] - v[b + 1] * v[c]);
  }
  return sum / 6;
}

/** Edges that are not shared by exactly two triangles in opposite directions. 0 means a closed, oriented shell. */
export function openEdges(shell: Shell): number {
  const directed = new Map<string, number>();
  for (let i = 0; i < shell.triangles.length; i += 3) {
    for (let k = 0; k < 3; k += 1) {
      const key = `${shell.triangles[i + k]}>${shell.triangles[i + ((k + 1) % 3)]}`;
      directed.set(key, (directed.get(key) ?? 0) + 1);
    }
  }
  let bad = 0;
  for (const [key, times] of directed) {
    const [from, to] = key.split('>');
    if (times !== 1 || directed.get(`${to}>${from}`) !== 1) bad += 1;
  }
  return bad;
}

/** Joins shells into one mesh, shifting the indices. */
export function mergeShells(shells: Shell[]): Shell {
  const vertices: number[] = [];
  const triangles: number[] = [];
  for (const shell of shells) {
    const offset = vertices.length / 3;
    for (const v of shell.vertices) vertices.push(v);
    for (const t of shell.triangles) triangles.push(t + offset);
  }
  return { vertices, triangles };
}
