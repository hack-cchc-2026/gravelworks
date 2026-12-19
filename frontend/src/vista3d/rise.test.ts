import { afterEach, describe, expect, it, vi } from 'vitest';
import { frameBounds } from './framing';
import {
  easeInOutCubic,
  LEVELS_FLAT,
  levelsAt,
  levelsEnd,
  levelsFor,
  PLAN_ELEVATION,
  planRise,
  planTransition,
  prefersReducedMotion,
  reachedStage,
  RISE_MS,
  risePose,
  shouldPlay,
  STAGE_MAX_MS,
  totalMs,
  TURN_MS,
  turnProgress,
  tweensEnd,
} from './rise';
import { STAGES, type Stage } from './stages';

const BOX = { minX: 0, maxX: 12, minY: 0, maxY: 8, height: 3 };
const OPTIONS = { fov: 30, aspect: 1.6 };

afterEach(() => vi.unstubAllGlobals());

describe('easeInOutCubic', () => {
  it('goes from 0 to 1, passes the middle at one half and never leaves the range', () => {
    expect(easeInOutCubic(0)).toBe(0);
    expect(easeInOutCubic(0.5)).toBeCloseTo(0.5, 10);
    expect(easeInOutCubic(1)).toBe(1);
    expect(easeInOutCubic(-3)).toBe(0);
    expect(easeInOutCubic(7)).toBe(1);
  });

  it('is slow at both ends and never goes back', () => {
    expect(easeInOutCubic(0.1)).toBeLessThan(0.1);
    expect(easeInOutCubic(0.9)).toBeGreaterThan(0.9);
    let previous = 0;
    for (let t = 0; t <= 1; t += 0.05) {
      const value = easeInOutCubic(t);
      expect(value).toBeGreaterThanOrEqual(previous);
      previous = value;
    }
  });
});

describe('levelsFor', () => {
  it('stands the stage and every stage before it, and keeps the rest flat', () => {
    expect(levelsFor('structure')).toEqual({ structure: 1, walls: 0, roof: 0, finish: 0 });
    expect(levelsFor('roof')).toEqual({ structure: 1, walls: 1, roof: 1, finish: 0 });
    expect(levelsFor('finish')).toEqual({ structure: 1, walls: 1, roof: 1, finish: 1 });
  });
});

describe('the rise from the plan', () => {
  const ALL: Stage[] = [...STAGES];

  it('takes about 2.5 s with the four stages, and the camera turn comes after', () => {
    const tweens = planRise(ALL);
    expect(tweensEnd(tweens)).toBeCloseTo(RISE_MS, 6);
    expect(RISE_MS).toBeGreaterThanOrEqual(2400);
    expect(RISE_MS).toBeLessThanOrEqual(2600);
    expect(totalMs(tweens)).toBeCloseTo(RISE_MS + TURN_MS, 6);
  });

  it('does not wait for a stage without solids: the empty one takes no time', () => {
    const tweens = planRise(['structure', 'walls', 'finish']);
    expect(tweensEnd(tweens)).toBeGreaterThan(2000);
    expect(tweensEnd(tweens)).toBeLessThanOrEqual(RISE_MS);
    const roof = tweens.find((tween) => tween.stage === 'roof');
    expect(roof?.duration).toBe(0);
    // The finish starts when the walls are half way, not after an empty gap.
    const walls = tweens.find((tween) => tween.stage === 'walls');
    const finish = tweens.find((tween) => tween.stage === 'finish');
    expect(finish?.delay).toBeCloseTo((walls?.delay ?? 0) + (walls?.duration ?? 0) / 2, 6);
  });

  it('never takes a stage longer than its maximum, even with a single stage', () => {
    const tweens = planRise(['walls']);
    expect(tweens.find((tween) => tween.stage === 'walls')?.duration).toBe(STAGE_MAX_MS);
    expect(tweensEnd(tweens)).toBe(STAGE_MAX_MS);
  });

  it('starts everything flat', () => {
    expect(levelsAt(LEVELS_FLAT, planRise(ALL), 0)).toEqual(LEVELS_FLAT);
    expect(turnProgress(0, RISE_MS)).toBe(0);
  });

  it('raises the structure first, then the walls, then the roof, and the finish last', () => {
    const tweens = planRise(ALL);
    const early = levelsAt(LEVELS_FLAT, tweens, 300);
    expect(early.structure).toBeGreaterThan(0);
    expect(early.walls).toBe(0);

    const middle = levelsAt(LEVELS_FLAT, tweens, 900);
    expect(middle.structure).toBeGreaterThan(middle.walls);
    expect(middle.walls).toBeGreaterThan(middle.roof);
    expect(middle.roof).toBeGreaterThanOrEqual(middle.finish);
    expect(middle.finish).toBe(0);

    const late = levelsAt(LEVELS_FLAT, tweens, RISE_MS - 100);
    expect(late.structure).toBe(1);
    expect(late.finish).toBeGreaterThan(0);
    expect(late.finish).toBeLessThan(1);
  });

  it('has every stage standing when the rise ends, and stays so', () => {
    const tweens = planRise(ALL);
    expect(levelsAt(LEVELS_FLAT, tweens, RISE_MS)).toEqual(levelsFor('finish'));
    expect(levelsAt(LEVELS_FLAT, tweens, RISE_MS * 3)).toEqual(levelsFor('finish'));
    expect(levelsEnd(LEVELS_FLAT, tweens)).toEqual(levelsFor('finish'));
  });

  it('keeps the camera still while the stages rise and turns it afterwards', () => {
    expect(turnProgress(RISE_MS - 1, RISE_MS)).toBe(0);
    expect(turnProgress(RISE_MS + TURN_MS / 2, RISE_MS)).toBeCloseTo(0.5, 10);
    expect(turnProgress(RISE_MS + TURN_MS, RISE_MS)).toBe(1);
  });

  it('reports the stage it is on, in order, and never one without solids', () => {
    const tweens = planRise(['structure', 'walls', 'finish']);
    expect(reachedStage(tweens, 0)).toBe('structure');
    const walls = tweens.find((tween) => tween.stage === 'walls');
    expect(reachedStage(tweens, (walls?.delay ?? 0) + 1)).toBe('walls');
    expect(reachedStage(tweens, RISE_MS)).toBe('finish');
    for (let elapsed = 0; elapsed <= RISE_MS; elapsed += 50) expect(reachedStage(tweens, elapsed)).not.toBe('roof');
  });

  it('reports nothing when no stage has solids', () => {
    expect(reachedStage(planRise([]), 1000)).toBeNull();
  });
});

describe('a change of stage', () => {
  const ALL: Stage[] = [...STAGES];

  it('raises only the stages that are missing, in order, from the level they are at', () => {
    const tweens = planTransition(levelsFor('structure'), 'roof', ALL);
    expect(tweens.map((tween) => tween.stage)).toEqual(['walls', 'roof']);
    expect(tweens.every((tween) => tween.from === 0 && tween.to === 1)).toBe(true);
    expect(levelsEnd(levelsFor('structure'), tweens)).toEqual(levelsFor('roof'));
    expect(tweens[0].delay).toBe(0);
    expect(tweens[1].delay).toBeGreaterThan(0);
  });

  it('lowers the last stage first when going back', () => {
    const tweens = planTransition(levelsFor('finish'), 'walls', ALL);
    expect(tweens.map((tween) => tween.stage)).toEqual(['finish', 'roof']);
    expect(tweens.every((tween) => tween.from === 1 && tween.to === 0)).toBe(true);
    expect(levelsEnd(levelsFor('finish'), tweens)).toEqual(levelsFor('walls'));
  });

  it('does nothing when the view is already at that stage', () => {
    expect(planTransition(levelsFor('walls'), 'walls', ALL)).toEqual([]);
  });

  it('starts from where an interrupted rise was', () => {
    const half = { structure: 1, walls: 0.5, roof: 0, finish: 0 };
    const tweens = planTransition(half, 'walls', ALL);
    expect(tweens).toEqual([expect.objectContaining({ stage: 'walls', from: 0.5, to: 1 })]);
  });

  it('changes a stage without solids at once', () => {
    const tweens = planTransition(levelsFor('structure'), 'roof', ['structure', 'walls']);
    const roof = tweens.find((tween) => tween.stage === 'roof');
    expect(roof).toMatchObject({ delay: 0, duration: 0, to: 1 });
    expect(levelsAt(levelsFor('structure'), tweens, 0).roof).toBe(1);
  });
});

describe('risePose', () => {
  const end = frameBounds(BOX, OPTIONS);

  it('ends exactly on the framing of "Centrar"', () => {
    const pose = risePose(BOX, OPTIONS, 1);
    expect(pose.position).toEqual(end.position);
    expect(pose.target).toEqual(end.target);
  });

  it('starts almost straight above the center, looking at the same point', () => {
    const pose = risePose(BOX, OPTIONS, 0);
    expect(pose.target).toEqual(end.target);
    const side = Math.hypot(pose.position[0] - pose.target[0], pose.position[2] - pose.target[2]);
    const up = pose.position[1] - pose.target[1];
    expect(up).toBeGreaterThan(side * 10);
    expect(Math.atan2(up, side) * (180 / Math.PI)).toBeCloseTo(PLAN_ELEVATION, 5);
    // The sheet reads upright: the camera sits on the +Z side, so plan up (negative Z) is up on the screen.
    expect(pose.position[2]).toBeGreaterThan(pose.target[2]);
    expect(pose.position[0]).toBeCloseTo(pose.target[0], 6);
  });

  it('swings down in an arc: it stays above its final height and turns toward the side', () => {
    let previousSide = -1;
    for (let t = 0; t <= 1.0001; t += 0.1) {
      const pose = risePose(BOX, OPTIONS, t);
      expect(pose.position[1]).toBeGreaterThanOrEqual(end.position[1] - 1e-9);
      const side = Math.hypot(pose.position[0] - pose.target[0], pose.position[2] - pose.target[2]);
      expect(side).toBeGreaterThanOrEqual(previousSide);
      previousSide = side;
    }
  });

  it('keeps the camera at the distance it computes, from the target', () => {
    const pose = risePose(BOX, OPTIONS, 0.4);
    const distance = Math.hypot(...pose.position.map((value, axis) => value - pose.target[axis]));
    expect(distance).toBeCloseTo(pose.distance, 6);
  });

  it('ends on the aerial framing when asked for it', () => {
    const bird = { ...OPTIONS, azimuth: 32, elevation: 60 };
    expect(risePose(BOX, bird, 1).position).toEqual(frameBounds(BOX, bird).position);
  });
});

describe('shouldPlay', () => {
  it('plays by default', () => {
    expect(shouldPlay(false)).toBe(true);
  });

  it('does not play while recording or comparing', () => {
    expect(shouldPlay(true)).toBe(false);
  });

  it('does not play with prefers-reduced-motion: the stage is set without animating', () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === '(prefers-reduced-motion: reduce)' }));
    expect(shouldPlay(false)).toBe(false);
  });
});

describe('prefersReducedMotion', () => {
  it('is false where there is no matchMedia (jsdom)', () => {
    expect(prefersReducedMotion()).toBe(false);
  });

  it('follows the system setting', () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === '(prefers-reduced-motion: reduce)' }));
    expect(prefersReducedMotion()).toBe(true);
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    expect(prefersReducedMotion()).toBe(false);
  });
});
