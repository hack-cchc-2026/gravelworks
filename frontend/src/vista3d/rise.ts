/**
 * Timing of "Levantar desde el plano" (the model rising from the plan). Pure: no three, no React.
 *
 * The solids grow in Y from their base, from 0 to their real height, by groups: first the slabs, then the walls and
 * partitions, and last the pieces (columns, doors, windows and any other count item). Each group starts a little after
 * the one before, with a smooth ease. When the last group stands, the camera turns from the plan view (straight above)
 * to the usual isometric view, the one "Centrar" uses.
 */
import { frameBounds, DEFAULT_AZIMUTH, DEFAULT_ELEVATION, type FramingOptions, type Vec3 } from './framing';
import type { Bounds, Solid } from './geometry';

export type RiseGroup = 'slab' | 'wall' | 'piece';

/** In the order they rise. */
export const RISE_GROUPS: readonly RiseGroup[] = ['slab', 'wall', 'piece'];

/** What each group takes to grow, in ms. */
export const RISE_GROUP_MS = 1100;
/** The delay between the start of a group and the start of the next one, in ms. */
export const RISE_STAGGER_MS = 700;
/** From the start of the first group to the end of the last: about 2.5 s. */
export const RISE_MS = RISE_STAGGER_MS * (RISE_GROUPS.length - 1) + RISE_GROUP_MS;
/** The camera turn to the isometric view, after the last group stands. */
export const TURN_MS = 900;
/** The whole animation. */
export const TOTAL_MS = RISE_MS + TURN_MS;

/** The camera starts almost straight above the plan, not exactly: looking down the vertical axis has no "up". */
export const PLAN_ELEVATION = 88;
/** Azimuth of the plan view: the camera is on the +Z side, so the sheet reads upright (x to the right, y down). */
export const PLAN_AZIMUTH = 0;

export type RiseValues = Record<RiseGroup, number>;

export const RISE_DONE: RiseValues = { slab: 1, wall: 1, piece: 1 };
export const RISE_START: RiseValues = { slab: 0, wall: 0, piece: 0 };

/**
 * Which group a solid rises with. The distinction is by shape: areas are slabs, lines are walls and partitions, and
 * count items (columns, doors, windows) are pieces. A count item cannot be told apart by its name, which is free text.
 */
export function groupOf(kind: Solid['kind']): RiseGroup {
  if (kind === 'slab') return 'slab';
  if (kind === 'wall') return 'wall';
  return 'piece';
}

const clamp01 = (value: number) => (value < 0 ? 0 : value > 1 ? 1 : value);

export function easeInOutCubic(t: number): number {
  const x = clamp01(t);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

/** Eased progress of one group, from 0 to 1, `elapsed` ms after the animation started. */
export function riseProgress(group: RiseGroup, elapsed: number): number {
  const start = RISE_GROUPS.indexOf(group) * RISE_STAGGER_MS;
  return easeInOutCubic((elapsed - start) / RISE_GROUP_MS);
}

export function riseValues(elapsed: number): RiseValues {
  return { slab: riseProgress('slab', elapsed), wall: riseProgress('wall', elapsed), piece: riseProgress('piece', elapsed) };
}

/** Eased progress of the camera turn: 0 while the solids rise, 1 when the turn ends. */
export function turnProgress(elapsed: number): number {
  return easeInOutCubic((elapsed - RISE_MS) / TURN_MS);
}

export function isRiseOver(elapsed: number): boolean {
  return elapsed >= TOTAL_MS;
}

export type RisePose = { position: Vec3; target: Vec3; distance: number };

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const toRad = (degrees: number) => (degrees * Math.PI) / 180;

/**
 * Where the camera stands at `turn` (0 to 1): from straight above the box to the framing of `frameBounds`, always
 * looking at the center. At 1 it is exactly the framing of "Centrar" (or the aerial one, with `azimuth` and `elevation`).
 */
export function risePose(box: Bounds, options: FramingOptions, turn: number): RisePose {
  const end = frameBounds(box, options);
  const t = clamp01(turn);
  if (t >= 1) return { position: end.position, target: end.target, distance: end.distance };
  const plan = frameBounds(box, { ...options, azimuth: PLAN_AZIMUTH, elevation: PLAN_ELEVATION });
  const azimuth = lerp(PLAN_AZIMUTH, options.azimuth ?? DEFAULT_AZIMUTH, t);
  const elevation = lerp(PLAN_ELEVATION, options.elevation ?? DEFAULT_ELEVATION, t);
  const distance = lerp(plan.distance, end.distance, t);
  const a = toRad(azimuth);
  const e = toRad(elevation);
  const target = end.target;
  return {
    position: [
      target[0] + Math.sin(a) * Math.cos(e) * distance,
      target[1] + Math.sin(e) * distance,
      target[2] + Math.cos(a) * Math.cos(e) * distance,
    ],
    target,
    distance,
  };
}

/** The rise plays unless it is held off (recording, comparing) or the person asked for less motion; then the model just stands. */
export function shouldPlay(off: boolean, reduced: boolean = prefersReducedMotion()): boolean {
  return !off && !reduced;
}

/** Whether the person asked the system for less motion: then the model appears already standing. */
export function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}
