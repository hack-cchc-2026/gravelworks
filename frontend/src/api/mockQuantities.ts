/**
 * SIMULATION ONLY. Official quantities are computed by the backend engine;
 * this approximates the same formulas (reference contract 02 §3 to §5) so the
 * in-memory API returns believable totals. Drop/run is not simulated.
 */
import { qkey, uomFamily } from '../domain/quantityMatrix';
import type { Condition, Measurement, Page, Point, Shape } from './types';

const UOM_DIVISOR: Record<string, number> = {
  LF: 12,
  IN: 1,
  LM: 39.37,
  SF: 144,
  SY: 1296,
  IN2: 1,
  SM: 1550.0031,
  CY: 46656,
  M3: 61023.7441,
  EA: 1,
};

/** Quantities that never depend on the drawing scale. */
const SCALE_FREE = new Set(['count', 'areaCount', 'segmentCount', 'surfaceAreaSingleEnd', 'surfaceAreaBothEnds']);

type Dims = { H: number | null; W: number | null; D: number | null; Dia: number | null };

const positive = (value: number | null): number | null => (value !== null && value > 0 ? value : null);

function pathLengthPx(points: Point[], width: number, height: number, closed: boolean): number {
  let total = 0;
  const count = closed ? points.length : points.length - 1;
  for (let i = 0; i < count; i += 1) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    total += Math.hypot((b.x - a.x) * width, (b.y - a.y) * height);
  }
  return total;
}

function bezierLengthPx(shape: Shape, width: number, height: number): number {
  const [p0, p1] = shape.points;
  const [c1, c2] = shape.meta.control_points ?? [];
  if (!p0 || !p1 || !c1 || !c2) return pathLengthPx(shape.points, width, height, false);
  const px = [p0.x, p0.x + c1.x, p0.x + c2.x, p1.x].map((x) => x * width);
  const py = [p0.y, p0.y + c1.y, p0.y + c2.y, p1.y].map((y) => y * height);
  const at = (v: number[], t: number) =>
    (1 - t) ** 3 * v[0] + 3 * (1 - t) ** 2 * t * v[1] + 3 * (1 - t) * t ** 2 * v[2] + t ** 3 * v[3];
  let total = 0;
  for (let i = 1; i <= 100; i += 1) {
    const t0 = (i - 1) / 100;
    const t1 = i / 100;
    total += Math.hypot(at(px, t1) - at(px, t0), at(py, t1) - at(py, t0));
  }
  return total;
}

function polygonAreaPx(points: Point[], width: number, height: number): number {
  let sum = 0;
  for (let i = 0; i < points.length; i += 1) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    sum += a.x * width * (b.y * height) - b.x * width * (a.y * height);
  }
  return Math.abs(sum) / 2;
}

function isValidShape(shape: Shape): boolean {
  const inRange = (p: Point) => p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1;
  if (!shape.points.every(inRange)) return false;
  if (shape.type === 'polygon') return shape.points.length >= 3;
  if (shape.type === 'countItem') return shape.points.length >= 1;
  return shape.points.length >= 2;
}

/** Value of one quantity for one shape, in inches / in² / in³ / units. `null` = a dimension is missing. */
function shapeValue(
  type: string,
  condition: Condition,
  shape: Shape,
  page: { width: number; height: number; dpi: number; scale: number | null },
  dims: Dims,
): number | null {
  const { H, W, D, Dia } = dims;
  const scale = page.scale ?? 1;
  const slope = Math.sqrt(1 + (condition.slope_pct / 100) ** 2);
  const lengthIn = (px: number) => (px / page.dpi / scale) * 12;
  const areaIn2 = (px2: number) => (px2 / page.dpi ** 2 / scale ** 2) * 144;
  const times = (...values: (number | null)[]) =>
    values.some((v) => v === null) ? null : (values as number[]).reduce((a, b) => a * b, 1);

  if (condition.kind === 'linear') {
    const px = shape.type === 'lineBezier' ? bezierLengthPx(shape, page.width, page.height) : pathLengthPx(shape.points, page.width, page.height, false);
    const L = lengthIn(px) * slope;
    switch (type) {
      case 'lineLength': return L;
      case 'surfaceAreaSingleSide': return times(L, H);
      case 'surfaceAreaBothSides': return times(2, L, H);
      case 'surfaceAreaTopOrBottom': return times(L, W);
      case 'surfaceAreaTopAndBottom': return times(2, L, W);
      case 'surfaceAreaSingleEnd': return times(H, W);
      case 'surfaceAreaBothEnds': return times(2, H, W);
      case 'surfaceAreaRoundDuct': return times(L, Math.PI, Dia);
      case 'segmentCount': return 1;
      case 'volume': return times(L, W, H);
      default: return null;
    }
  }

  if (condition.kind === 'area') {
    const backouts = shape.meta.backouts ?? [];
    const gross = areaIn2(polygonAreaPx(shape.points, page.width, page.height)) * slope;
    switch (type) {
      case 'areaNoBackouts': return gross;
      case 'areaBackouts':
        return gross - backouts.reduce((sum, ring) => sum + areaIn2(polygonAreaPx(ring, page.width, page.height)) * slope, 0);
      case 'areaPerimeterNoBackouts': return lengthIn(pathLengthPx(shape.points, page.width, page.height, true));
      case 'areaPerimeter':
        return (
          lengthIn(pathLengthPx(shape.points, page.width, page.height, true)) +
          backouts.reduce((sum, ring) => sum + lengthIn(pathLengthPx(ring, page.width, page.height, true)), 0)
        );
      case 'areaCount': return 1;
      case 'volume': return times(gross, H);
      default: return null;
    }
  }

  const depth = D ?? W;
  switch (type) {
    case 'count': return 1;
    case 'totalHeight': return H;
    case 'countPerimeter': return W === null || depth === null ? null : 2 * (W + depth);
    case 'surfaceAreaSingleSide': return times(W, H);
    case 'surfaceAreaBothSides': return times(2, W, H);
    case 'surfaceAreaAllSides': return W === null || depth === null ? null : times(2 * (W + depth), H);
    case 'surfaceAreaTopOrBottom': return times(W, depth);
    case 'surfaceAreaTopAndBottom': return times(2, W, depth);
    case 'surfaceAreaSingleDepthSide': return times(depth, H);
    case 'surfaceAreaBothDepthSides': return times(2, depth, H);
    case 'volume': return times(W, H, depth);
    default: return null;
  }
}

/** Measurements of one condition on one page, one per configured quantity. */
export function simulateMeasurements(page: Page, condition: Condition, shapes: Shape[]): Measurement[] {
  const dims: Dims = {
    H: positive(condition.height_in),
    W: positive(condition.width_in),
    D: positive(condition.depth_in),
    Dia: positive(condition.diameter_in),
  };
  const width = page.width_px ?? 0;
  const height = page.height_px ?? 0;
  const dpi = page.dpi ?? 0;
  const scale = page.scale?.value ?? null;

  return condition.quantities.map((spec): Measurement => {
    const base = { condition_id: condition.id, qkey: qkey(spec) };
    const none = (reason: string): Measurement => ({ ...base, value: null, reason, warnings: [] });

    const needsScale = condition.kind !== 'count' && !SCALE_FREE.has(spec.type);
    if (needsScale) {
      if (scale === null) return none('missing_scale');
      if (!(scale > 0)) return none('invalid_scale');
      if (!(dpi > 0)) return none('invalid_dpi');
    }
    if (shapes.length === 0) return { ...base, value: 0, reason: null, warnings: [] };

    const warnings: string[] = [];
    let total = 0;
    let valid = 0;
    for (let i = 0; i < shapes.length; i += 1) {
      const shape = shapes[i];
      if (!isValidShape(shape)) {
        warnings.push(`shape_error:${i}`);
        continue;
      }
      const value = shapeValue(spec.type, condition, shape, { width, height, dpi, scale }, dims);
      if (value === null) return none('missing_dimension');
      total += value;
      valid += 1;
    }
    if (valid === 0) return { ...none('invalid_geometry'), warnings };
    if (total < 0) warnings.push('negative_area');

    const family = uomFamily(condition.kind, spec.type);
    const divisor = family === 'count' ? 1 : (UOM_DIVISOR[spec.uom] ?? 1);
    return { ...base, value: total / divisor, reason: null, warnings };
  });
}
