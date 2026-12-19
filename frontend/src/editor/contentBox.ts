import type { Point } from '../api/types';

/** A rectangle of the sheet in normalized coordinates (0 to 1, origin top left). */
export type NormRect = { x: number; y: number; width: number; height: number };

/** What «Ajustar» leaves around the content, on each side, as a share of its size. */
export const CONTENT_MARGIN = 0.08;
/** The content is never framed smaller than this share of the sheet: a lone count point is not a 2000 % zoom. */
export const MIN_CONTENT_SIZE = 0.05;
/** A pixel this light on every channel (0 to 255) is paper, not ink. */
export const INK_THRESHOLD = 235;
/** Longest side of the copy of the image that is scanned for ink. */
export const INK_SCAN_SIZE = 256;

type ShapeLike = { points: Point[]; control_points?: Point[] };

const finite = (point: Point) => Number.isFinite(point.x) && Number.isFinite(point.y);

/** Bounding box of every point of the measurements (Bézier control points included), or null with none. */
export function shapesBox(shapes: readonly ShapeLike[]): NormRect | null {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const add = (point: Point) => {
    if (!finite(point)) return;
    minX = Math.min(minX, point.x);
    minY = Math.min(minY, point.y);
    maxX = Math.max(maxX, point.x);
    maxY = Math.max(maxY, point.y);
  };
  for (const shape of shapes) {
    shape.points.forEach(add);
    // Control points are relative to the first point of the shape.
    const origin = shape.points[0];
    if (origin) shape.control_points?.forEach((point) => add({ x: origin.x + point.x, y: origin.y + point.y }));
  }
  if (minX > maxX || minY > maxY) return null;
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

/**
 * Bounding box of the ink of an RGBA image (ImageData layout): every pixel that is not close to
 * white and not transparent. Null for a blank image.
 */
export function inkBox(data: ArrayLike<number>, width: number, height: number, threshold = INK_THRESHOLD): NormRect | null {
  if (!(width > 0 && height > 0) || data.length < width * height * 4) return null;
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = (y * width + x) * 4;
      const ink = data[i + 3] > 16 && (data[i] < threshold || data[i + 1] < threshold || data[i + 2] < threshold);
      if (!ink) continue;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  if (maxX < 0) return null;
  return { x: minX / width, y: minY / height, width: (maxX + 1 - minX) / width, height: (maxY + 1 - minY) / height };
}

/**
 * The rectangle with the margin around it, never smaller than MIN_CONTENT_SIZE on a side and
 * kept on the sheet. A rectangle that covers the sheet comes back as the whole sheet.
 */
export function withMargin(rect: NormRect, margin = CONTENT_MARGIN): NormRect {
  const grow = (start: number, size: number) => {
    const padded = Math.max(size * (1 + 2 * margin), MIN_CONTENT_SIZE);
    const centre = start + size / 2;
    let from = centre - padded / 2;
    let to = centre + padded / 2;
    // Moved back onto the sheet rather than cut, so the content stays centred when it can.
    if (from < 0) {
      to = Math.min(1, to - from);
      from = 0;
    }
    if (to > 1) {
      from = Math.max(0, from - (to - 1));
      to = 1;
    }
    return { start: from, size: to - from };
  };
  const x = grow(rect.x, rect.width);
  const y = grow(rect.y, rect.height);
  return { x: x.start, y: y.start, width: x.size, height: y.size };
}

type Scannable = CanvasImageSource & { naturalWidth?: number; naturalHeight?: number; width?: number; height?: number };

const inkCache = new WeakMap<object, NormRect | null>();

/**
 * The ink of the sheet's image, scanned once per image on a copy at most INK_SCAN_SIZE wide.
 * Null when it cannot be read (no canvas, a tainted canvas, any error) or is blank: then the
 * whole sheet is framed.
 */
export function imageInkBox(image: Scannable, doc: Document = document): NormRect | null {
  if (inkCache.has(image)) return inkCache.get(image) ?? null;
  let box: NormRect | null = null;
  try {
    const width = image.naturalWidth || image.width || 0;
    const height = image.naturalHeight || image.height || 0;
    if (width > 0 && height > 0) {
      const scale = Math.min(1, INK_SCAN_SIZE / Math.max(width, height));
      const canvas = doc.createElement('canvas');
      canvas.width = Math.max(1, Math.round(width * scale));
      canvas.height = Math.max(1, Math.round(height * scale));
      const context = canvas.getContext('2d', { willReadFrequently: true });
      if (context) {
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
        box = inkBox(pixels.data, canvas.width, canvas.height);
      }
    }
  } catch (error) {
    console.error('could not scan the sheet for its content', error);
    box = null;
  }
  inkCache.set(image, box);
  return box;
}

/**
 * What «Ajustar» frames, with its margin: the measurements of the sheet; with none, the ink of
 * the image; when that cannot be read, null (the whole sheet).
 */
export function contentBox(shapes: readonly ShapeLike[], ink: () => NormRect | null): NormRect | null {
  const box = shapesBox(shapes) ?? ink();
  return box ? withMargin(box) : null;
}
