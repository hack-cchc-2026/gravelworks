import type { Page, Point, Shape } from '../../api/types';
import { formatQuantity } from '../../lib/quantities';
import type { FitRect, ScreenPoint } from '../fit';

/*
 * The measure written over a drawn shape: the length of a line (per segment, or in total on
 * its longest segment) and the surface of an area at its centre. Pure: the component only
 * draws what comes out of here. Metres come from the sheet's own scale, the same conversion
 * as the DXF export and the 3D view (inches of paper per foot, at the sheet's dpi); the
 * frontend only formats, it never replaces the quantities the backend measures.
 */

const M_PER_FT = 0.3048;

/** A label is hidden when the stretch it names is shorter than this on screen, in pixels. */
export const LABEL_MIN_SCREEN_PX = 40;
/** Text size of a label, in screen pixels. */
export const LABEL_FONT_PX = 11;
/** Space between the text and the edge of its background, in screen pixels. */
export const LABEL_PADDING_PX = 4;
/** Height of one line of text of a label, in screen pixels. */
export const LABEL_LINE_PX = LABEL_FONT_PX + 3;
/** Steps used to measure a bezier. */
const BEZIER_STEPS = 48;

/** A label placed at a point of the fitted plan (its centre). Its size is fixed on screen. */
export type MeasureLabel = { key: string; x: number; y: number; text: string };

/** Metres per pixel of the sheet image, or null when the sheet has no size, dpi or scale to measure with. */
export function metersPerPx(page: Page): number | null {
  const { width_px: width, height_px: height, dpi, scale } = page;
  if (width === null || height === null || !(width > 0) || !(height > 0)) return null;
  if (dpi === null || !(dpi > 0) || !scale || !(scale.value > 0) || !Number.isFinite(scale.value)) return null;
  return M_PER_FT / (dpi * scale.value);
}

/** "8,00 m". */
export function formatLength(meters: number): string {
  return formatQuantity(meters, 'LM');
}

/** "123,45 m²". */
export function formatArea(squareMeters: number): string {
  return formatQuantity(squareMeters, 'SM');
}

/** Whether a label fits a stretch that measures `screenPx` on screen. */
export function labelFits(screenPx: number): boolean {
  return screenPx >= LABEL_MIN_SCREEN_PX;
}

const GLYPH_EM: Record<string, number> = { ',': 0.28, '.': 0.28, ' ': 0.28, m: 0.83, '²': 0.33 };

/** Size of the label for `text` in screen pixels: an estimate from the glyph widths of Arial, enough to draw its background. */
export function labelSize(text: string): { width: number; height: number } {
  const lines = text.split('\n');
  const widest = Math.max(
    ...lines.map((line) => [...line].reduce((sum, char) => sum + (GLYPH_EM[char] ?? (/\d/.test(char) ? 0.56 : 0.58)), 0)),
  );
  return {
    width: Math.ceil(widest * LABEL_FONT_PX) + 2 * LABEL_PADDING_PX,
    height: lines.length * LABEL_LINE_PX + 2 * LABEL_PADDING_PX - 4,
  };
}

type Segment = { a: ScreenPoint; b: ScreenPoint; meters: number; screenPx: number };

function segmentsOf(points: Point[], page: Page, mpp: number, fit: FitRect, zoom: number): Segment[] {
  const width = page.width_px as number;
  const height = page.height_px as number;
  const segments: Segment[] = [];
  for (let i = 1; i < points.length; i += 1) {
    const [p, q] = [points[i - 1], points[i]];
    segments.push({
      a: { x: p.x * fit.width, y: p.y * fit.height },
      b: { x: q.x * fit.width, y: q.y * fit.height },
      meters: Math.hypot((q.x - p.x) * width, (q.y - p.y) * height) * mpp,
      screenPx: Math.hypot((q.x - p.x) * fit.width, (q.y - p.y) * fit.height) * zoom,
    });
  }
  return segments;
}

const midpoint = (a: ScreenPoint, b: ScreenPoint): ScreenPoint => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

function lineLabels(shape: Shape, segments: Segment[], detailed: boolean): MeasureLabel[] {
  if (segments.length === 0) return [];
  const total = segments.reduce((sum, segment) => sum + segment.meters, 0);
  const longest = segments.reduce((best, segment, i) => (segment.screenPx > segments[best].screenPx ? i : best), 0);
  const labels: MeasureLabel[] = [];
  segments.forEach((segment, i) => {
    const isLongest = i === longest;
    // At rest only the total is written, once, on the longest segment; selected, every segment that fits.
    if (!labelFits(segment.screenPx) || !(detailed || isLongest)) return;
    const at = midpoint(segment.a, segment.b);
    const own = formatLength(detailed ? segment.meters : total);
    const text = detailed && isLongest && segments.length > 1 ? `${own}\nTotal ${formatLength(total)}` : own;
    labels.push({ key: `${shape.id}:${i}`, ...at, text });
  });
  return labels;
}

/** A bezier (control points relative to the start, as in the API) as short straight segments. */
function bezierSegments(shape: Shape, page: Page, mpp: number, fit: FitRect, zoom: number): Segment[] {
  const [start, end] = shape.points;
  const controls = shape.meta.control_points;
  if (!start || !end || !controls || controls.length < 2) return segmentsOf(shape.points.slice(0, 2), page, mpp, fit, zoom);
  const c1 = { x: start.x + controls[0].x, y: start.y + controls[0].y };
  const c2 = { x: start.x + controls[1].x, y: start.y + controls[1].y };
  const at = (t: number): Point => {
    const u = 1 - t;
    const k = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
    return {
      x: k[0] * start.x + k[1] * c1.x + k[2] * c2.x + k[3] * end.x,
      y: k[0] * start.y + k[1] * c1.y + k[2] * c2.y + k[3] * end.y,
    };
  };
  return segmentsOf(Array.from({ length: BEZIER_STEPS + 1 }, (_, i) => at(i / BEZIER_STEPS)), page, mpp, fit, zoom);
}

/** Signed area and centroid of a ring (normalized points) in pixels of the sheet image. */
function ringStats(ring: Point[], width: number, height: number): { area: number; cx: number; cy: number } {
  let twice = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < ring.length; i += 1) {
    const [p, q] = [ring[i], ring[(i + 1) % ring.length]];
    const cross = p.x * width * (q.y * height) - q.x * width * (p.y * height);
    twice += cross;
    cx += (p.x * width + q.x * width) * cross;
    cy += (p.y * height + q.y * height) * cross;
  }
  if (twice === 0) {
    const n = ring.length || 1;
    return {
      area: 0,
      cx: (ring.reduce((sum, p) => sum + p.x, 0) / n) * width,
      cy: (ring.reduce((sum, p) => sum + p.y, 0) / n) * height,
    };
  }
  return { area: twice / 2, cx: cx / (3 * twice), cy: cy / (3 * twice) };
}

function areaLabels(shape: Shape, page: Page, mpp: number, fit: FitRect, zoom: number): MeasureLabel[] {
  if (shape.points.length < 3) return [];
  const width = page.width_px as number;
  const height = page.height_px as number;
  const outer = ringStats(shape.points, width, height);
  const holes = (shape.meta.backouts ?? []).filter((ring) => ring.length >= 3).map((ring) => ringStats(ring, width, height));
  const pixels = Math.abs(outer.area) - holes.reduce((sum, hole) => sum + Math.abs(hole.area), 0);
  const xs = shape.points.map((p) => p.x * fit.width * zoom);
  const ys = shape.points.map((p) => p.y * fit.height * zoom);
  const text = formatArea(Math.max(pixels, 0) * mpp * mpp);
  const size = labelSize(text);
  // The label must fit inside the area on screen: its width decides, its height as well.
  if (!labelFits(Math.max(...xs) - Math.min(...xs)) || Math.max(...ys) - Math.min(...ys) < size.height) return [];
  return [{ key: shape.id, x: (outer.cx / width) * fit.width, y: (outer.cy / height) * fit.height, text }];
}

/**
 * The labels of one shape. `detailed`: the shape is selected or of the active partida, so a
 * line shows each of its segments, not only the total. Counts have none. Empty without scale.
 */
export function measureLabelsFor(shape: Shape, page: Page, fit: FitRect, zoom: number, detailed: boolean): MeasureLabel[] {
  const mpp = metersPerPx(page);
  if (mpp === null || !(zoom > 0) || shape.points.some((p) => !Number.isFinite(p.x) || !Number.isFinite(p.y))) return [];
  switch (shape.type) {
    case 'line':
      return lineLabels(shape, segmentsOf(shape.points, page, mpp, fit, zoom), detailed).slice(0, 64);
    case 'lineBezier': {
      const curve = bezierSegments(shape, page, mpp, fit, zoom);
      const total = curve.reduce((sum, segment) => sum + segment.meters, 0);
      const length = curve.reduce((sum, segment) => sum + segment.screenPx, 0);
      const middle = curve[Math.floor(curve.length / 2)];
      if (!middle || !labelFits(length)) return [];
      return [{ key: shape.id, ...middle.a, text: formatLength(total) }];
    }
    case 'polygon':
      return areaLabels(shape, page, mpp, fit, zoom);
    default:
      return [];
  }
}
