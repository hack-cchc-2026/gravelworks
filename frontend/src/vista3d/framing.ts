/**
 * Initial framing of the 3D view. Pure: no three, no React. From the box around the model it gives where the camera
 * stands and what it looks at, for an isometric view that keeps the whole model inside the frame with a margin.
 *
 * World axes follow the scene: plan x is X, plan y (down the sheet) is Z and up is Y.
 */
import type { Bounds } from './geometry';

export type Vec3 = [number, number, number];

export type Framing = {
  /** Point the camera looks at: the center of the box. */
  target: Vec3;
  position: Vec3;
  /** Distance from the target to the camera. */
  distance: number;
  /** Radius of the sphere around the box. */
  radius: number;
};

export type FramingOptions = {
  /** Vertical field of view, in degrees. */
  fov: number;
  /** Width over height of the canvas. */
  aspect: number;
  /** Angle around the vertical axis, from +Z toward +X. */
  azimuth?: number;
  /** Angle above the ground. */
  elevation?: number;
  /** The fitted distance is multiplied by this, so the model never touches the edge. */
  margin?: number;
};

export const DEFAULT_AZIMUTH = 45;
export const DEFAULT_ELEVATION = 35;
export const DEFAULT_MARGIN = 1.1;
/** The aerial three-quarter view ("Vista de pájaro"): higher than the isometric one, seen from a corner. */
export const BIRD_AZIMUTH = 32;
export const BIRD_ELEVATION = 60;
/** A box thinner than this (flat sheets, a single count item) is treated as this thick, in meters. */
const MIN_EXTENT_M = 1;

const toRad = (degrees: number) => (degrees * Math.PI) / 180;
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const normalize = (v: Vec3): Vec3 => {
  const length = Math.hypot(...v);
  return [v[0] / length, v[1] / length, v[2] / length];
};

/**
 * Camera position and target for a box. Every corner of the box is projected on the camera's axes, so the distance is
 * the smallest one that fits them all (a sphere would leave a long, low building small in the frame).
 */
export function frameBounds(box: Bounds, { fov, aspect, azimuth = DEFAULT_AZIMUTH, elevation = DEFAULT_ELEVATION, margin = DEFAULT_MARGIN }: FramingOptions): Framing {
  const half: Vec3 = [
    Math.max(box.maxX - box.minX, MIN_EXTENT_M) / 2,
    Math.max(box.height, MIN_EXTENT_M) / 2,
    Math.max(box.maxY - box.minY, MIN_EXTENT_M) / 2,
  ];
  const target: Vec3 = [(box.minX + box.maxX) / 2, box.height / 2, (box.minY + box.maxY) / 2];
  const radius = Math.hypot(...half);

  const a = toRad(azimuth);
  const e = toRad(elevation);
  // Unit vector from the target toward the camera.
  const back: Vec3 = [Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)];
  const right = normalize(cross([-back[0], -back[1], -back[2]], [0, 1, 0]));
  const up = cross(right, [-back[0], -back[1], -back[2]]);

  const tanV = Math.tan(toRad(fov) / 2);
  const tanH = tanV * (Number.isFinite(aspect) && aspect > 0 ? aspect : 1);

  // A corner at depth `d` along `back` is seen at distance D - d: it fits when its offset is within that times the tangent.
  let fitted = 0;
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const corner: Vec3 = [sx * half[0], sy * half[1], sz * half[2]];
        const depth = dot(corner, back);
        fitted = Math.max(fitted, depth + Math.abs(dot(corner, right)) / tanH, depth + Math.abs(dot(corner, up)) / tanV);
      }
    }
  }
  const distance = Math.max(fitted * margin, radius * 1.2);
  return {
    target,
    position: [target[0] + back[0] * distance, target[1] + back[1] * distance, target[2] + back[2] * distance],
    distance,
    radius,
  };
}
