/**
 * Timing of the construction stages and of "Levantar desde el plano" (the model rising from the plan). Pure: no
 * three, no React.
 *
 * Each stage (structure, walls, roof, finish) has a level from 0 (flat) to 1 (standing at its real height). A change of
 * stage is a set of tweens, one per stage whose level changes: going up, the stages rise in building order; going down,
 * the last stage sinks first. Each starts a little after the one before, with a smooth ease. "Levantar desde el plano"
 * is the trip from flat to the last stage, followed by a turn of the camera from the plan view (straight above) to the
 * usual isometric one, the one "Centrar" uses.
 */
import { frameBounds, DEFAULT_AZIMUTH, DEFAULT_ELEVATION, type FramingOptions, type Vec3 } from './framing';
import type { Bounds } from './geometry';
import { LAST_STAGE, stageIndex, STAGES, type Stage } from './stages';

/** The whole trip from flat to the last stage, about 2.5 s. A change of a single stage never takes longer than `STAGE_MAX_MS`. */
export const RISE_MS = 2500;
/** What one stage takes to grow, at most, in ms. */
export const STAGE_MAX_MS = 1100;
/** A stage starts this share of its own duration after the one before. */
export const STAGGER_SHARE = 0.5;
/** The camera turn to the isometric view, after the last stage stands. */
export const TURN_MS = 900;

/** The camera starts almost straight above the plan, not exactly: looking down the vertical axis has no "up". */
export const PLAN_ELEVATION = 88;
/** Azimuth of the plan view: the camera is on the +Z side, so the sheet reads upright (x to the right, y down). */
export const PLAN_AZIMUTH = 0;

/** How far each stage has risen, from 0 to 1. */
export type StageLevels = Record<Stage, number>;

export const LEVELS_FLAT: StageLevels = { structure: 0, walls: 0, roof: 0, finish: 0 };

/** The levels of a view that shows `stage` and every stage before it. */
export function levelsFor(stage: Stage): StageLevels {
  const last = stageIndex(stage);
  return Object.fromEntries(STAGES.map((candidate, index) => [candidate, index <= last ? 1 : 0])) as StageLevels;
}

export type Tween = { stage: Stage; from: number; to: number; delay: number; duration: number };

const clamp01 = (value: number) => (value < 0 ? 0 : value > 1 ? 1 : value);

export function easeInOutCubic(t: number): number {
  const x = clamp01(t);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

/**
 * The tweens that take the view from `from` to showing `target` and the stages before it. Only the stages with solids
 * (`active`) take time; the others change at once, so they never leave a gap in the sequence. The sequence of `n`
 * stages takes `RISE_MS`, with no stage over `STAGE_MAX_MS`.
 */
export function planTransition(from: StageLevels, target: Stage, active: readonly Stage[], totalMs: number = RISE_MS): Tween[] {
  const to = levelsFor(target);
  const changing = STAGES.filter((stage) => from[stage] !== to[stage]);
  const rising = changing.filter((stage) => to[stage] > from[stage]);
  // Going up the first stage goes first; going down the last one does.
  const order = rising.length >= changing.length - rising.length ? changing : [...changing].reverse();
  const timed = order.filter((stage) => active.includes(stage));
  const duration = Math.min(STAGE_MAX_MS, totalMs / (1 + Math.max(timed.length - 1, 0) * STAGGER_SHARE));
  return order.map((stage) => {
    const position = timed.indexOf(stage);
    return position < 0
      ? { stage, from: from[stage], to: to[stage], delay: 0, duration: 0 }
      : { stage, from: from[stage], to: to[stage], delay: position * duration * STAGGER_SHARE, duration };
  });
}

/** The trip from flat to the last stage. */
export const planRise = (active: readonly Stage[]): Tween[] => planTransition(LEVELS_FLAT, LAST_STAGE, active);

/** When the last tween ends, in ms. */
export function tweensEnd(tweens: readonly Tween[]): number {
  return tweens.reduce((end, tween) => Math.max(end, tween.delay + tween.duration), 0);
}

function valueAt(tween: Tween, elapsed: number): number {
  if (tween.duration <= 0) return elapsed >= tween.delay ? tween.to : tween.from;
  return tween.from + (tween.to - tween.from) * easeInOutCubic((elapsed - tween.delay) / tween.duration);
}

/** The levels `elapsed` ms into the tweens, starting from `from`. */
export function levelsAt(from: StageLevels, tweens: readonly Tween[], elapsed: number): StageLevels {
  const levels = { ...from };
  for (const tween of tweens) levels[tween.stage] = valueAt(tween, elapsed);
  return levels;
}

/** The levels when the tweens are over. */
export function levelsEnd(from: StageLevels, tweens: readonly Tween[]): StageLevels {
  return levelsAt(from, tweens, tweensEnd(tweens));
}

/**
 * The last stage that has started to rise (the one "Levantar desde el plano" is on), or `null` before any starts.
 * Only stages that take time count: a stage without solids is never reported.
 */
export function reachedStage(tweens: readonly Tween[], elapsed: number): Stage | null {
  let reached: Stage | null = null;
  for (const tween of tweens) {
    if (tween.duration > 0 && elapsed >= tween.delay && (reached === null || stageIndex(tween.stage) > stageIndex(reached))) reached = tween.stage;
  }
  return reached;
}

/** Eased progress of the camera turn: 0 while the stages rise, 1 when the turn ends. `riseEnd` is when the rise ends. */
export function turnProgress(elapsed: number, riseEnd: number = RISE_MS): number {
  return easeInOutCubic((elapsed - riseEnd) / TURN_MS);
}

/** The whole "Levantar desde el plano": the rise and then the turn of the camera. */
export function totalMs(tweens: readonly Tween[]): number {
  return tweensEnd(tweens) + TURN_MS;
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

/** Whether the person asked the system for less motion: then a stage is set without animating. */
export function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** The animation plays unless it is held off (recording, comparing) or the person asked for less motion. */
export function shouldPlay(off: boolean, reduced: boolean = prefersReducedMotion()): boolean {
  return !off && !reduced;
}
