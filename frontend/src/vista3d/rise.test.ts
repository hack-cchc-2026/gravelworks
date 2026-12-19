import { afterEach, describe, expect, it, vi } from 'vitest';
import { frameBounds } from './framing';
import {
  easeInOutCubic,
  groupOf,
  isRiseOver,
  PLAN_ELEVATION,
  prefersReducedMotion,
  RISE_GROUP_MS,
  RISE_MS,
  RISE_STAGGER_MS,
  riseProgress,
  risePose,
  riseValues,
  shouldPlay,
  TOTAL_MS,
  TURN_MS,
  turnProgress,
} from './rise';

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

describe('the timing', () => {
  it('rises in about 2.5 s and the camera turn comes after', () => {
    expect(RISE_MS).toBe(RISE_STAGGER_MS * 2 + RISE_GROUP_MS);
    expect(RISE_MS).toBeGreaterThanOrEqual(2400);
    expect(RISE_MS).toBeLessThanOrEqual(2600);
    expect(TOTAL_MS).toBe(RISE_MS + TURN_MS);
  });

  it('starts everything flat', () => {
    expect(riseValues(0)).toEqual({ slab: 0, wall: 0, piece: 0 });
    expect(turnProgress(0)).toBe(0);
  });

  it('raises the slabs first, then the walls, and the pieces last', () => {
    const early = riseValues(RISE_STAGGER_MS);
    expect(early.slab).toBeGreaterThan(0);
    expect(early.wall).toBe(0);
    expect(early.piece).toBe(0);

    const middle = riseValues(RISE_STAGGER_MS * 1.5);
    expect(middle.slab).toBeGreaterThan(middle.wall);
    expect(middle.wall).toBeGreaterThan(middle.piece);
    expect(middle.piece).toBe(0);

    const late = riseValues(RISE_STAGGER_MS * 2 + RISE_GROUP_MS / 2);
    expect(late.slab).toBe(1);
    expect(late.wall).toBeGreaterThan(late.piece);
    expect(late.piece).toBeGreaterThan(0);
  });

  it('has every group standing when the rise ends, and not a moment before for the last one', () => {
    expect(riseValues(RISE_MS)).toEqual({ slab: 1, wall: 1, piece: 1 });
    expect(riseProgress('piece', RISE_MS - 1)).toBeLessThan(1);
    expect(riseValues(RISE_MS + 5000)).toEqual({ slab: 1, wall: 1, piece: 1 });
  });

  it('keeps the camera still while the solids rise and turns it afterwards', () => {
    expect(turnProgress(RISE_MS - 1)).toBe(0);
    expect(turnProgress(RISE_MS + TURN_MS / 2)).toBeCloseTo(0.5, 10);
    expect(turnProgress(TOTAL_MS)).toBe(1);
  });

  it('is over after the turn', () => {
    expect(isRiseOver(TOTAL_MS - 1)).toBe(false);
    expect(isRiseOver(TOTAL_MS)).toBe(true);
  });
});

describe('groupOf', () => {
  it('puts areas first, lines second and count items last', () => {
    expect(groupOf('slab')).toBe('slab');
    expect(groupOf('wall')).toBe('wall');
    expect(groupOf('box')).toBe('piece');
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
    // Seen from above: the camera is over the center and high, not at the side.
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

  it('does not play with prefers-reduced-motion: the model is standing from the start', () => {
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
