/**
 * "Comparar con el plano": pure logic. No three, no React. The plan image is laid over the 3D canvas, clipped at a
 * draggable divider. To make it coincide with the floor of the model, the four corners of the sheet are projected with
 * the matrices of the live camera and the image is placed on the rectangle they draw, instead of assuming a framing.
 */

/** Where the camera looks from while comparing: straight down, with the top of the sheet at the top of the screen. */
export const COMPARE_AZIMUTH = 0;
export const COMPARE_ELEVATION = 90;
/** Little margin around the sheet: the plan is the point of this view. */
export const COMPARE_MARGIN = 1.04;

export const DEFAULT_PERCENT = 50;
export const KEY_STEP = 2;
export const KEY_STEP_BIG = 10;

/** A rectangle on the canvas, in CSS pixels from its top-left corner. */
export type PixelRect = { left: number; top: number; width: number; height: number };
export type Point3 = [number, number, number];

/** The four corners of a sheet of `width` x `depth` meters, laid on the floor at height `y`: top-left first, clockwise. */
export function sheetCorners(sheet: { width: number; depth: number }, y = 0): [Point3, Point3, Point3, Point3] {
  return [
    [0, y, 0],
    [sheet.width, y, 0],
    [sheet.width, y, sheet.depth],
    [0, y, sheet.depth],
  ];
}

/**
 * A world point on the canvas, in CSS pixels, from the column-major matrices of a camera (three's `elements`):
 * `projection` and the inverse of its world matrix. `null` when the point is behind the camera.
 */
export function projectPoint(point: Point3, projection: ArrayLike<number>, viewInverse: ArrayLike<number>, width: number, height: number): { x: number; y: number } | null {
  const [px, py, pz] = point;
  const view = (row: number) => viewInverse[row] * px + viewInverse[row + 4] * py + viewInverse[row + 8] * pz + viewInverse[row + 12];
  const vx = view(0);
  const vy = view(1);
  const vz = view(2);
  const clip = (row: number) => projection[row] * vx + projection[row + 4] * vy + projection[row + 8] * vz + projection[row + 12];
  const w = clip(3);
  if (!(w > 0)) return null;
  const ndcX = clip(0) / w;
  const ndcY = clip(1) / w;
  return { x: ((ndcX + 1) / 2) * width, y: ((1 - ndcY) / 2) * height };
}

/**
 * The rectangle that the sheet takes on the canvas, or `null` when the canvas has no size or a corner is behind the
 * camera. The camera looks straight down with rotation locked, so the four corners draw an axis-aligned rectangle;
 * the box around them is what the image is placed on.
 */
export function projectSheet(
  sheet: { width: number; depth: number },
  projection: ArrayLike<number>,
  viewInverse: ArrayLike<number>,
  canvas: { width: number; height: number },
  y = 0,
): PixelRect | null {
  if (!(canvas.width > 0) || !(canvas.height > 0)) return null;
  const points = sheetCorners(sheet, y).map((corner) => projectPoint(corner, projection, viewInverse, canvas.width, canvas.height));
  if (points.some((point) => point === null)) return null;
  const xs = points.map((point) => point?.x ?? 0);
  const ys = points.map((point) => point?.y ?? 0);
  const left = Math.min(...xs);
  const top = Math.min(...ys);
  const width = Math.max(...xs) - left;
  const height = Math.max(...ys) - top;
  if (![left, top, width, height].every(Number.isFinite) || width <= 0 || height <= 0) return null;
  return { left, top, width, height };
}

/** Rounds a rectangle to half a pixel, so a camera that stands still never re-renders the screen. */
export function roundRect(rect: PixelRect): PixelRect {
  const half = (value: number) => Math.round(value * 2) / 2;
  return { left: half(rect.left), top: half(rect.top), width: half(rect.width), height: half(rect.height) };
}

export function sameRect(a: PixelRect | null, b: PixelRect | null): boolean {
  if (a === null || b === null) return a === b;
  return a.left === b.left && a.top === b.top && a.width === b.width && a.height === b.height;
}

/** Keeps the divider inside the canvas. Anything that is not a number goes back to the middle. */
export function clampPercent(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_PERCENT;
  return Math.min(100, Math.max(0, value));
}

/** Where the divider goes when the pointer is at `clientX` over a canvas that starts at `left` and is `width` wide. */
export function percentFromPointer(clientX: number, left: number, width: number): number {
  if (!(width > 0)) return DEFAULT_PERCENT;
  return clampPercent(((clientX - left) / width) * 100);
}

/** The `clip-path` that shows only what lies left of the divider. */
export function clipLeftOf(percent: number): string {
  const p = clampPercent(percent);
  return `inset(0 ${+(100 - p).toFixed(2)}% 0 0)`;
}

/** The divider after a key: arrows move it, shift makes the step bigger, Home and End go to the ends. `null` if the key is not for it. */
export function percentAfterKey(current: number, key: string, shift = false): number | null {
  const step = shift ? KEY_STEP_BIG : KEY_STEP;
  switch (key) {
    case 'ArrowLeft':
    case 'ArrowDown':
      return clampPercent(current - step);
    case 'ArrowRight':
    case 'ArrowUp':
      return clampPercent(current + step);
    case 'PageDown':
      return clampPercent(current - KEY_STEP_BIG);
    case 'PageUp':
      return clampPercent(current + KEY_STEP_BIG);
    case 'Home':
      return 0;
    case 'End':
      return 100;
    default:
      return null;
  }
}

/** Why the plan cannot be compared with the model on this sheet, or `null` when it can. */
export function compareBlocker(imageUrl: string | null | undefined, sheet: { width: number; depth: number } | null, imageFailed = false): string | null {
  if (!imageUrl) return 'La hoja no tiene imagen para comparar.';
  if (!sheet) return 'La hoja no tiene escala: sin ella el plano y el modelo no se pueden poner a la misma medida.';
  if (imageFailed) return 'No se pudo cargar la imagen de la hoja.';
  return null;
}

export const COMPARE_RECORD_REASON = 'No se puede grabar mientras comparas con el plano. Apaga la comparación.';
export const COMPARE_BIRD_REASON = 'No se puede usar mientras comparas con el plano: la cámara mira desde arriba. Apaga la comparación.';
