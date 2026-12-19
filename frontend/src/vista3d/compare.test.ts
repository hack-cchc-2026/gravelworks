import { PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import {
  clampPercent,
  clipLeftOf,
  COMPARE_AZIMUTH,
  COMPARE_ELEVATION,
  COMPARE_MARGIN,
  compareBlocker,
  DEFAULT_PERCENT,
  percentAfterKey,
  percentFromPointer,
  projectPoint,
  projectSheet,
  roundRect,
  sameRect,
  sheetCorners,
} from './compare';
import { frameBounds } from './framing';

const SHEET = { width: 40, depth: 25 };
const FOV = 30;

/** A real three camera put where `frameBounds` says, looking straight down: the matrices are the ones the scene reads. */
function cameraOver(sheet: { width: number; depth: number }, canvas: { width: number; height: number }, shift: [number, number] = [0, 0], zoom = 1) {
  const framing = frameBounds(
    { minX: 0, maxX: sheet.width, minY: 0, maxY: sheet.depth, height: 0 },
    { fov: FOV, aspect: canvas.width / canvas.height, azimuth: COMPARE_AZIMUTH, elevation: COMPARE_ELEVATION, margin: COMPARE_MARGIN },
  );
  const camera = new PerspectiveCamera(FOV, canvas.width / canvas.height, 0.1, 1000);
  // The orbit keeps a hair of tilt at the pole, on the side of +Z (that is what keeps the top of the sheet up).
  camera.position.set(framing.target[0] + shift[0], framing.target[1] + (framing.distance / zoom) * Math.cos(1e-6), framing.target[2] + shift[1] + (framing.distance / zoom) * Math.sin(1e-6));
  camera.lookAt(framing.target[0] + shift[0], framing.target[1], framing.target[2] + shift[1]);
  camera.updateMatrixWorld();
  return camera;
}

const rectOf = (camera: PerspectiveCamera, canvas: { width: number; height: number }, y = 0) =>
  projectSheet(SHEET, camera.projectionMatrix.elements, camera.matrixWorldInverse.elements, canvas, y);

describe('sheetCorners', () => {
  it('gives the four corners on the floor, top-left first and clockwise', () => {
    expect(sheetCorners(SHEET, -0.02)).toEqual([
      [0, -0.02, 0],
      [40, -0.02, 0],
      [40, -0.02, 25],
      [0, -0.02, 25],
    ]);
  });
});

describe('projectSheet', () => {
  it.each([
    ['wide canvas', { width: 1100, height: 600 }],
    ['square canvas', { width: 700, height: 700 }],
    ['phone canvas', { width: 390, height: 640 }],
  ])('puts the sheet whole and centered on a %s, with the aspect of the sheet', (_name, canvas) => {
    const rect = rectOf(cameraOver(SHEET, canvas), canvas);
    expect(rect).not.toBeNull();
    const { left, top, width, height } = rect!;
    expect(left).toBeGreaterThanOrEqual(0);
    expect(top).toBeGreaterThanOrEqual(0);
    expect(left + width).toBeLessThanOrEqual(canvas.width);
    expect(top + height).toBeLessThanOrEqual(canvas.height);
    expect(left + width / 2).toBeCloseTo(canvas.width / 2, 0);
    expect(top + height / 2).toBeCloseTo(canvas.height / 2, 0);
    expect(width / height).toBeCloseTo(SHEET.width / SHEET.depth, 2);
    // It fills the canvas on its tight side, minus the margin.
    const fill = Math.max(width / canvas.width, height / canvas.height);
    expect(fill).toBeGreaterThan(0.9);
  });

  it('keeps the top of the sheet at the top of the screen and the left at the left', () => {
    const canvas = { width: 800, height: 600 };
    const camera = cameraOver(SHEET, canvas);
    const [topLeft, topRight, , bottomLeft] = sheetCorners(SHEET).map((corner) => projectPoint(corner, camera.projectionMatrix.elements, camera.matrixWorldInverse.elements, canvas.width, canvas.height)!);
    expect(topLeft.x).toBeLessThan(topRight.x);
    expect(topLeft.y).toBeLessThan(bottomLeft.y);
    expect(topLeft.y).toBeCloseTo(topRight.y, 3);
    expect(topLeft.x).toBeCloseTo(bottomLeft.x, 3);
  });

  it('follows the camera when the person zooms or pans', () => {
    const canvas = { width: 800, height: 600 };
    const base = rectOf(cameraOver(SHEET, canvas), canvas)!;
    const closer = rectOf(cameraOver(SHEET, canvas, [0, 0], 2), canvas)!;
    expect(closer.width).toBeCloseTo(base.width * 2, 0);
    expect(closer.left + closer.width / 2).toBeCloseTo(canvas.width / 2, 0);

    // Moving the camera 5 m to the right shifts the sheet to the left by 5 m worth of pixels.
    const panned = rectOf(cameraOver(SHEET, canvas, [5, 0]), canvas)!;
    const pixelsPerMeter = base.width / SHEET.width;
    expect(base.left - panned.left).toBeCloseTo(5 * pixelsPerMeter, 0);
    expect(panned.top).toBeCloseTo(base.top, 3);
  });

  it('is the same rectangle the floor of the model takes: a corner lands where its projection says', () => {
    const canvas = { width: 800, height: 600 };
    const camera = cameraOver(SHEET, canvas);
    const rect = rectOf(camera, canvas, -0.02)!;
    // Independent check with three: project the corner and convert from NDC.
    const ndc = new Vector3(SHEET.width, -0.02, SHEET.depth).project(camera);
    expect(rect.left + rect.width).toBeCloseTo(((ndc.x + 1) / 2) * canvas.width, 3);
    expect(rect.top + rect.height).toBeCloseTo(((1 - ndc.y) / 2) * canvas.height, 3);
  });

  it('gives nothing when the canvas has no size or the sheet is behind the camera', () => {
    const canvas = { width: 800, height: 600 };
    const camera = cameraOver(SHEET, canvas);
    expect(rectOf(camera, { width: 0, height: 600 })).toBeNull();
    expect(rectOf(camera, { width: 800, height: 0 })).toBeNull();
    // Camera looking down from under the floor: every corner is behind it.
    const under = new PerspectiveCamera(FOV, 800 / 600, 0.1, 1000);
    under.position.set(20, -50, 12);
    under.lookAt(20, -100, 12);
    under.updateMatrixWorld();
    expect(rectOf(under, canvas)).toBeNull();
  });
});

describe('top view framing', () => {
  it('is finite and looks straight down at the middle of the sheet', () => {
    const framing = frameBounds({ minX: 0, maxX: 40, minY: 0, maxY: 25, height: 0 }, { fov: FOV, aspect: 1.5, azimuth: COMPARE_AZIMUTH, elevation: COMPARE_ELEVATION });
    expect(framing.position.every(Number.isFinite)).toBe(true);
    expect(framing.position[0]).toBeCloseTo(20, 6);
    expect(framing.position[2]).toBeCloseTo(12.5, 6);
    expect(framing.position[1]).toBeCloseTo(framing.distance, 6);
  });
});

describe('rectangles', () => {
  it('rounds to half a pixel, so a camera that stands still is the same rectangle', () => {
    const a = roundRect({ left: 10.12, top: 20.38, width: 300.26, height: 200.74 });
    expect(a).toEqual({ left: 10, top: 20.5, width: 300.5, height: 200.5 });
    expect(sameRect(a, roundRect({ left: 10.2, top: 20.4, width: 300.3, height: 200.7 }))).toBe(true);
    expect(sameRect(a, { ...a, width: 301 })).toBe(false);
    expect(sameRect(null, null)).toBe(true);
    expect(sameRect(a, null)).toBe(false);
  });
});

describe('divider', () => {
  it('starts in the middle', () => {
    expect(DEFAULT_PERCENT).toBe(50);
  });

  it('keeps the percent inside 0..100 and goes back to the middle on nonsense', () => {
    expect(clampPercent(-5)).toBe(0);
    expect(clampPercent(140)).toBe(100);
    expect(clampPercent(33)).toBe(33);
    expect(clampPercent(Number.NaN)).toBe(50);
    expect(clampPercent(Number.POSITIVE_INFINITY)).toBe(50);
  });

  it('turns the pointer position into a percent of the canvas', () => {
    expect(percentFromPointer(300, 100, 400)).toBe(50);
    expect(percentFromPointer(100, 100, 400)).toBe(0);
    expect(percentFromPointer(900, 100, 400)).toBe(100);
    expect(percentFromPointer(50, 100, 400)).toBe(0);
    // A canvas without width (jsdom) cannot say anything: the middle.
    expect(percentFromPointer(300, 0, 0)).toBe(50);
  });

  it('clips what is right of the divider', () => {
    expect(clipLeftOf(50)).toBe('inset(0 50% 0 0)');
    expect(clipLeftOf(0)).toBe('inset(0 100% 0 0)');
    expect(clipLeftOf(100)).toBe('inset(0 0% 0 0)');
    expect(clipLeftOf(33.333)).toBe('inset(0 66.67% 0 0)');
    expect(clipLeftOf(250)).toBe('inset(0 0% 0 0)');
  });

  it('moves with the arrows, in bigger steps with shift, and to the ends with Home and End', () => {
    expect(percentAfterKey(50, 'ArrowRight')).toBe(52);
    expect(percentAfterKey(50, 'ArrowLeft')).toBe(48);
    expect(percentAfterKey(50, 'ArrowUp')).toBe(52);
    expect(percentAfterKey(50, 'ArrowDown')).toBe(48);
    expect(percentAfterKey(50, 'ArrowRight', true)).toBe(60);
    expect(percentAfterKey(50, 'PageUp')).toBe(60);
    expect(percentAfterKey(50, 'PageDown')).toBe(40);
    expect(percentAfterKey(50, 'Home')).toBe(0);
    expect(percentAfterKey(50, 'End')).toBe(100);
    expect(percentAfterKey(99, 'ArrowRight')).toBe(100);
    expect(percentAfterKey(1, 'ArrowLeft')).toBe(0);
    expect(percentAfterKey(50, 'a')).toBeNull();
    expect(percentAfterKey(50, 'Tab')).toBeNull();
  });
});

describe('compareBlocker', () => {
  it('lets compare when the sheet has an image and a size in meters', () => {
    expect(compareBlocker('/api/pages/p1/image', SHEET)).toBeNull();
  });

  it('says why not when there is no image, no scale or the image does not load', () => {
    expect(compareBlocker('', SHEET)).toMatch(/no tiene imagen/);
    expect(compareBlocker(null, SHEET)).toMatch(/no tiene imagen/);
    expect(compareBlocker('/api/pages/p1/image', null)).toMatch(/no tiene escala/);
    expect(compareBlocker('/api/pages/p1/image', SHEET, true)).toMatch(/No se pudo cargar/);
  });
});
