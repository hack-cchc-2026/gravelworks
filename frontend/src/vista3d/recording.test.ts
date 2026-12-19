import { describe, expect, it } from 'vitest';
import { frameBounds } from './framing';
import type { Bounds } from './geometry';
import {
  canRecordCanvas,
  elapsedSeconds,
  MIME_CANDIDATES,
  orbitPath,
  orbitPosition,
  orbitProgress,
  pickMimeType,
  RECORD_SECONDS,
  recordingFileName,
} from './recording';

const BUILDING: Bounds = { minX: 2, maxX: 32, minY: 1, maxY: 17, height: 2.6 };
const OPTIONS = { fov: 30, aspect: 16 / 9 };
const DURATION = RECORD_SECONDS * 1000;

describe('pickMimeType', () => {
  it('prefers vp9 when the browser can record it', () => {
    expect(pickMimeType(() => true)).toBe('video/webm;codecs=vp9');
  });

  it('falls back to plain webm without vp9', () => {
    expect(pickMimeType((type) => type === 'video/webm')).toBe('video/webm');
  });

  it('asks in order and gives null when nothing is supported', () => {
    const asked: string[] = [];
    expect(
      pickMimeType((type) => {
        asked.push(type);
        return false;
      }),
    ).toBeNull();
    expect(asked).toEqual([...MIME_CANDIDATES]);
  });
});

describe('recordingFileName', () => {
  it('uses the slug of the project', () => {
    expect(recordingFileName('Sede vecinal Pudahuel')).toBe('recorrido-sede-vecinal-pudahuel.webm');
    expect(recordingFileName('Edificio Las Araucarias')).toBe('recorrido-edificio-las-araucarias.webm');
  });

  it('falls back when the project has no name yet', () => {
    expect(recordingFileName(undefined)).toBe('recorrido-proyecto.webm');
    expect(recordingFileName('')).toBe('recorrido-proyecto.webm');
  });
});

describe('orbit', () => {
  const path = orbitPath(BUILDING, OPTIONS);
  const distanceTo = (position: [number, number, number]) => Math.hypot(position[0] - path.target[0], position[1] - path.target[1], position[2] - path.target[2]);

  it('lasts 15 seconds and ends where it started, after one turn', () => {
    expect(RECORD_SECONDS).toBe(15);
    const start = orbitPosition(path, 0, DURATION);
    const end = orbitPosition(path, DURATION, DURATION);
    for (let axis = 0; axis < 3; axis++) expect(end[axis]).toBeCloseTo(start[axis], 6);
  });

  it('starts on the isometric view, from +Z toward +X', () => {
    const [x, , z] = orbitPosition(path, 0, DURATION);
    expect((Math.atan2(x - path.target[0], z - path.target[2]) * 180) / Math.PI).toBeCloseTo(45, 6);
  });

  it('is at the opposite side after half the time', () => {
    const start = orbitPosition(path, 0, DURATION);
    const half = orbitPosition(path, DURATION / 2, DURATION);
    expect(half[0] - path.target[0]).toBeCloseTo(-(start[0] - path.target[0]), 6);
    expect(half[2] - path.target[2]).toBeCloseTo(-(start[2] - path.target[2]), 6);
  });

  it('turns at a constant speed', () => {
    const angle = (ms: number) => {
      const [x, , z] = orbitPosition(path, ms, DURATION);
      return Math.atan2(x - path.target[0], z - path.target[2]);
    };
    // The difference between two angles, folded into (-pi, pi].
    const turn = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from));
    const quarter = turn(angle(0), angle(DURATION / 4));
    expect(turn(angle(DURATION / 4), angle(DURATION / 2))).toBeCloseTo(quarter, 6);
    expect(turn(angle(DURATION / 2), angle((DURATION * 3) / 4))).toBeCloseTo(quarter, 6);
    expect(Math.abs(quarter)).toBeCloseTo(Math.PI / 2, 6);
  });

  it('keeps the same distance and height all along, so the zoom never pulses', () => {
    const first = distanceTo(orbitPosition(path, 0, DURATION));
    for (let ms = 0; ms <= DURATION; ms += 500) {
      const position = orbitPosition(path, ms, DURATION);
      expect(distanceTo(position)).toBeCloseTo(first, 6);
      expect(position[1]).toBeCloseTo(path.target[1] + path.height, 6);
    }
  });

  it('is far enough to fit the box from every side', () => {
    const farthest = Math.max(...[0, 45, 90, 135, 180, 225, 270, 315].map((azimuth) => frameBounds(BUILDING, { ...OPTIONS, azimuth, elevation: 30 }).distance));
    expect(distanceTo(orbitPosition(path, 0, DURATION))).toBeGreaterThanOrEqual(farthest - 1e-6);
  });

  it('looks at the center of the model', () => {
    expect(path.target).toEqual([17, 1.3, 9]);
  });

  it('clamps the progress outside of the duration', () => {
    expect(orbitProgress(-50, DURATION)).toBe(0);
    expect(orbitProgress(DURATION * 3, DURATION)).toBe(1);
    expect(orbitProgress(NaN, DURATION)).toBe(0);
    expect(orbitProgress(DURATION / 3, DURATION)).toBeCloseTo(1 / 3, 9);
  });
});

describe('elapsedSeconds', () => {
  it('counts whole seconds from 0 up to the total', () => {
    expect(elapsedSeconds(0)).toBe(0);
    expect(elapsedSeconds(999)).toBe(0);
    expect(elapsedSeconds(1000)).toBe(1);
    expect(elapsedSeconds(14_999)).toBe(14);
    expect(elapsedSeconds(60_000)).toBe(RECORD_SECONDS);
    expect(elapsedSeconds(-5)).toBe(0);
  });
});

describe('canRecordCanvas', () => {
  it('is false where there is no MediaRecorder, as in jsdom', () => {
    expect(canRecordCanvas()).toBe(false);
  });
});
