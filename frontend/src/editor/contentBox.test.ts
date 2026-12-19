import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  CONTENT_MARGIN,
  contentBox,
  imageInkBox,
  inkBox,
  MIN_CONTENT_SIZE,
  shapesBox,
  withMargin,
  type NormRect,
} from './contentBox';

function expectRect(actual: NormRect | null, expected: NormRect) {
  expect(actual).not.toBeNull();
  expect(actual!.x).toBeCloseTo(expected.x, 9);
  expect(actual!.y).toBeCloseTo(expected.y, 9);
  expect(actual!.width).toBeCloseTo(expected.width, 9);
  expect(actual!.height).toBeCloseTo(expected.height, 9);
}

/** An RGBA image, white, with the listed pixels in black. */
function pixels(width: number, height: number, ink: [number, number][] = [], fill = 255) {
  const data = new Uint8ClampedArray(width * height * 4).fill(fill);
  for (const [x, y] of ink) data.set([0, 0, 0, 255], (y * width + x) * 4);
  return data;
}

describe('shapesBox', () => {
  it('spans every point of every measurement', () => {
    const box = shapesBox([
      { points: [{ x: 0.2, y: 0.3 }, { x: 0.5, y: 0.35 }] },
      { points: [{ x: 0.4, y: 0.6 }] },
    ]);
    expectRect(box, { x: 0.2, y: 0.3, width: 0.3, height: 0.3 });
  });

  it('counts the control points of a curve, which are relative to its first point', () => {
    const box = shapesBox([{ points: [{ x: 0.5, y: 0.5 }, { x: 0.6, y: 0.5 }], control_points: [{ x: 0, y: -0.2 }, { x: 0.1, y: -0.2 }] }]);
    expectRect(box, { x: 0.5, y: 0.3, width: 0.1, height: 0.2 });
  });

  it('is null without measurements, or with points that are not numbers', () => {
    expect(shapesBox([])).toBeNull();
    expect(shapesBox([{ points: [] }])).toBeNull();
    expect(shapesBox([{ points: [{ x: Number.NaN, y: 0.5 }] }])).toBeNull();
  });
});

describe('inkBox', () => {
  it('finds the pixels that are not close to white', () => {
    const box = inkBox(pixels(10, 5, [[2, 1], [6, 3]]), 10, 5);
    expectRect(box, { x: 0.2, y: 0.2, width: 0.5, height: 0.6 });
  });

  it('takes a light grey as paper and a mid grey as ink', () => {
    const data = pixels(4, 4);
    data.set([240, 240, 240, 255], 0); // paper
    data.set([200, 200, 200, 255], (2 * 4 + 3) * 4); // ink at (3, 2)
    expectRect(inkBox(data, 4, 4), { x: 0.75, y: 0.5, width: 0.25, height: 0.25 });
  });

  it('ignores transparent pixels and is null for a blank or wrong image', () => {
    const clear = pixels(4, 4, [], 0); // every channel 0, alpha 0 included
    expect(inkBox(clear, 4, 4)).toBeNull();
    expect(inkBox(pixels(4, 4), 4, 4)).toBeNull();
    expect(inkBox(pixels(4, 4), 0, 4)).toBeNull();
    expect(inkBox(new Uint8ClampedArray(8), 4, 4)).toBeNull();
  });
});

describe('withMargin', () => {
  it('adds 8 % of the size on each side', () => {
    expect(CONTENT_MARGIN).toBe(0.08);
    expectRect(withMargin({ x: 0.3, y: 0.4, width: 0.25, height: 0.1 }), {
      x: 0.3 - 0.02,
      y: 0.4 - 0.008,
      width: 0.25 * 1.16,
      height: 0.1 * 1.16,
    });
  });

  it('never frames less than the minimum, around the same centre', () => {
    expectRect(withMargin({ x: 0.5, y: 0.5, width: 0, height: 0 }), {
      x: 0.5 - MIN_CONTENT_SIZE / 2,
      y: 0.5 - MIN_CONTENT_SIZE / 2,
      width: MIN_CONTENT_SIZE,
      height: MIN_CONTENT_SIZE,
    });
  });

  it('stays on the sheet: moved back from an edge, and the whole sheet at most', () => {
    expectRect(withMargin({ x: 0, y: 0.9, width: 0.2, height: 0.1 }), { x: 0, y: 1 - 0.116, width: 0.232, height: 0.116 });
    expectRect(withMargin({ x: 0, y: 0, width: 1, height: 1 }), { x: 0, y: 0, width: 1, height: 1 });
  });
});

describe('contentBox', () => {
  it('frames the measurements with the margin, without looking at the image', () => {
    const ink = vi.fn(() => ({ x: 0, y: 0, width: 1, height: 1 }));
    const box = contentBox([{ points: [{ x: 0.2, y: 0.2 }, { x: 0.7, y: 0.6 }] }], ink);
    expectRect(box, withMargin({ x: 0.2, y: 0.2, width: 0.5, height: 0.4 }));
    expect(ink).not.toHaveBeenCalled();
  });

  it('frames the ink without measurements, and the whole sheet (null) when there is none', () => {
    expectRect(contentBox([], () => ({ x: 0.1, y: 0.1, width: 0.5, height: 0.5 })), withMargin({ x: 0.1, y: 0.1, width: 0.5, height: 0.5 }));
    expect(contentBox([], () => null)).toBeNull();
  });
});

describe('imageInkBox', () => {
  afterEach(() => vi.restoreAllMocks());

  /** A canvas whose 2D context draws nothing and returns the given pixels. */
  function fakeDocument(context: Partial<CanvasRenderingContext2D> | null) {
    const canvas = { width: 0, height: 0, getContext: vi.fn(() => context) };
    return { canvas, doc: { createElement: vi.fn(() => canvas) } as unknown as Document };
  }

  it('scans a copy at most 256 px wide, once per image', () => {
    const getImageData = vi.fn((_x: number, _y: number, width: number, height: number) => ({
      data: pixels(width, height, [[64, 32]]),
    }));
    const { canvas, doc } = fakeDocument({ drawImage: vi.fn(), getImageData } as unknown as CanvasRenderingContext2D);
    const image = { naturalWidth: 2048, naturalHeight: 1024 } as unknown as HTMLImageElement;
    const box = imageInkBox(image, doc);
    expect(canvas.width).toBe(256);
    expect(canvas.height).toBe(128);
    expectRect(box, { x: 64 / 256, y: 32 / 128, width: 1 / 256, height: 1 / 128 });
    expect(imageInkBox(image, doc)).toBe(box);
    expect(getImageData).toHaveBeenCalledTimes(1);
  });

  it('is null (the whole sheet) without a 2D context', () => {
    const { doc } = fakeDocument(null);
    expect(imageInkBox({ naturalWidth: 100, naturalHeight: 100 } as unknown as HTMLImageElement, doc)).toBeNull();
  });

  it('is null when the canvas is tainted, and says so in the console', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const getImageData = vi.fn(() => {
      throw new DOMException('The canvas has been tainted by cross-origin data.', 'SecurityError');
    });
    const { doc } = fakeDocument({ drawImage: vi.fn(), getImageData } as unknown as CanvasRenderingContext2D);
    expect(imageInkBox({ naturalWidth: 100, naturalHeight: 100 } as unknown as HTMLImageElement, doc)).toBeNull();
    expect(error).toHaveBeenCalled();
  });

  it('is null for an image without a size', () => {
    const { doc, canvas } = fakeDocument(null);
    expect(imageInkBox({ naturalWidth: 0, naturalHeight: 0 } as unknown as HTMLImageElement, doc)).toBeNull();
    expect(canvas.getContext).not.toHaveBeenCalled();
  });
});
