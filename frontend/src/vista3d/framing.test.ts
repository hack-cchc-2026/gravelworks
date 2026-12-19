import { describe, expect, it } from 'vitest';
import { frameBounds, type Vec3 } from './framing';
import type { Bounds } from './geometry';

const BUILDING: Bounds = { minX: 2, maxX: 32, minY: 1, maxY: 17, height: 2.6 };
const FOV = 45;

/** Normalized device coordinates of a point seen from the framing, computed independently of `frameBounds`. */
function project(point: Vec3, from: Vec3, to: Vec3, aspect: number): { x: number; y: number; depth: number } {
  const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const norm = (v: Vec3): Vec3 => {
    const l = Math.hypot(...v);
    return [v[0] / l, v[1] / l, v[2] / l];
  };
  const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const forward = norm(sub(to, from));
  const right = norm(cross(forward, [0, 1, 0]));
  const up = cross(right, forward);
  const rel = sub(point, from);
  const depth = dot(rel, forward);
  const tan = Math.tan((FOV * Math.PI) / 360);
  return { x: dot(rel, right) / (depth * tan * aspect), y: dot(rel, up) / (depth * tan), depth };
}

const corners = (box: Bounds): Vec3[] =>
  [box.minX, box.maxX].flatMap((x) => [0, box.height].flatMap((y) => [box.minY, box.maxY].map((z): Vec3 => [x, y, z])));

describe('frameBounds', () => {
  it('looks at the center of the box', () => {
    const { target } = frameBounds(BUILDING, { fov: FOV, aspect: 16 / 9 });
    expect(target).toEqual([17, 1.3, 9]);
  });

  it('stands at 45 degrees of azimuth and 35 of elevation', () => {
    const { target, position, distance } = frameBounds(BUILDING, { fov: FOV, aspect: 16 / 9 });
    const [dx, dy, dz] = [position[0] - target[0], position[1] - target[1], position[2] - target[2]];
    expect(Math.hypot(dx, dy, dz)).toBeCloseTo(distance, 6);
    expect((Math.asin(dy / distance) * 180) / Math.PI).toBeCloseTo(35, 6);
    expect((Math.atan2(dx, dz) * 180) / Math.PI).toBeCloseTo(45, 6);
  });

  it.each([
    ['wide canvas', 16 / 9],
    ['square canvas', 1],
    ['tall canvas', 0.6],
  ])('keeps every corner of the box inside the frame on a %s', (_name, aspect) => {
    const { position, target } = frameBounds(BUILDING, { fov: FOV, aspect });
    for (const corner of corners(BUILDING)) {
      const { x, y, depth } = project(corner, position, target, aspect);
      expect(depth).toBeGreaterThan(0);
      expect(Math.abs(x)).toBeLessThan(1);
      expect(Math.abs(y)).toBeLessThan(1);
    }
  });

  it('leaves a margin without shrinking the model to a speck', () => {
    const aspect = 16 / 9;
    const { position, target } = frameBounds(BUILDING, { fov: FOV, aspect, margin: 1.15 });
    const reach = Math.max(...corners(BUILDING).flatMap((corner) => {
      const { x, y } = project(corner, position, target, aspect);
      return [Math.abs(x), Math.abs(y)];
    }));
    expect(reach).toBeGreaterThan(0.6);
    expect(reach).toBeLessThan(0.95);
  });

  it('moves away when the margin grows or the box is bigger', () => {
    const base = frameBounds(BUILDING, { fov: FOV, aspect: 1.5 });
    expect(frameBounds(BUILDING, { fov: FOV, aspect: 1.5, margin: 1.5 }).distance).toBeGreaterThan(base.distance);
    const bigger = { ...BUILDING, maxX: 62 };
    expect(frameBounds(bigger, { fov: FOV, aspect: 1.5 }).distance).toBeGreaterThan(base.distance);
  });

  it('frames a flat box and a single point without dividing by zero', () => {
    const flat = frameBounds({ minX: 0, maxX: 10, minY: 0, maxY: 6, height: 0 }, { fov: FOV, aspect: 1.5 });
    expect(Number.isFinite(flat.distance)).toBe(true);
    expect(flat.target).toEqual([5, 0, 3]);
    const point = frameBounds({ minX: 4, maxX: 4, minY: 4, maxY: 4, height: 0 }, { fov: FOV, aspect: 1.5 });
    expect(point.distance).toBeGreaterThan(0);
    expect(Number.isFinite(point.position[0])).toBe(true);
  });

  it('falls back to a square canvas when the aspect is not usable', () => {
    expect(frameBounds(BUILDING, { fov: FOV, aspect: Number.NaN }).distance).toBeCloseTo(frameBounds(BUILDING, { fov: FOV, aspect: 1 }).distance, 6);
  });
});
