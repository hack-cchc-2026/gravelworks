import type { Page, Point, ScaleRequest } from '../../api/types';
import { parseDecimal } from '../../conditions/dimensions';
import { findPreset } from './presets';

/**
 * Scale calibration (reference contract 02 §7):
 *   px    = hypot(dx · width_px, dy · height_px)   pixels of the ORIGINAL image
 *   feet  = metres / 0.3048, or feet + inches / 12
 *   scale = (px / dpi) / feet                       inches of paper per real foot
 * The frontend computes the scale; the quantities are always the backend's.
 */

export const METERS_PER_FOOT = 0.3048;
const INCHES_PER_FOOT = 12;

export type CalibrationUnit = 'm' | 'ft';

/** What the person typed as the known distance. */
export type KnownDistance = { unit: 'm'; meters: string } | { unit: 'ft'; feet: string; inches: string };

type PageSize = Pick<Page, 'width_px' | 'height_px' | 'dpi'>;

/** The page has what calibration needs: the size and resolution of the original image. */
export function canCalibrate(page: PageSize): boolean {
  return [page.width_px, page.height_px, page.dpi].every((n) => n !== null && n > 0 && Number.isFinite(n));
}

/** Distance between two normalized points, in pixels of the original image. */
export function pixelDistance(a: Point, b: Point, page: PageSize): number {
  return Math.hypot((b.x - a.x) * (page.width_px ?? Number.NaN), (b.y - a.y) * (page.height_px ?? Number.NaN));
}

/**
 * The known distance in feet, or `null` while it cannot be used: empty, not a
 * number, negative, zero in total, or 12 inches or more.
 */
export function knownFeet(distance: KnownDistance): number | null {
  if (distance.unit === 'm') {
    const meters = parseDecimal(distance.meters);
    if (meters === null || !(meters > 0) || !Number.isFinite(meters)) return null;
    return meters / METERS_PER_FOOT;
  }
  const feet = parseDecimal(distance.feet);
  const inches = parseDecimal(distance.inches);
  if (feet === null && inches === null) return null;
  const f = feet ?? 0;
  const i = inches ?? 0;
  if (!(f >= 0) || !(i >= 0) || i >= INCHES_PER_FOOT || !Number.isFinite(f)) return null;
  const total = f + i / INCHES_PER_FOOT;
  return total > 0 ? total : null;
}

/** Inches of the field are 12 or more: worth saying, since the field looks valid otherwise. */
export function inchesTooLarge(distance: KnownDistance): boolean {
  if (distance.unit !== 'ft') return false;
  const inches = parseDecimal(distance.inches);
  return inches !== null && inches >= INCHES_PER_FOOT;
}

export type DistanceProblem = 'inches' | 'invalid';

/**
 * What is wrong with what was typed, to say it next to the field: `null` while
 * it is empty (nothing to say yet) or valid.
 */
export function distanceProblem(distance: KnownDistance): DistanceProblem | null {
  const typed = distance.unit === 'm' ? distance.meters : `${distance.feet}${distance.inches}`;
  if (typed.trim() === '') return null;
  if (inchesTooLarge(distance)) return 'inches';
  return knownFeet(distance) === null ? 'invalid' : null;
}

/**
 * The calibrated scale in inches of paper per real foot, or `null` when it
 * cannot be computed (missing points, same point twice, no size or dpi, no distance).
 */
export function calibrateScale(points: readonly Point[], page: PageSize, feet: number | null): number | null {
  if (points.length !== 2 || feet === null || !(feet > 0) || !canCalibrate(page)) return null;
  const px = pixelDistance(points[0], points[1], page);
  if (!(px > 0)) return null;
  const value = px / (page.dpi as number) / feet;
  return value > 0 && Number.isFinite(value) ? value : null;
}

/**
 * Body of `PUT /pages/{id}/scale` for a calibrated scale. When it is a preset
 * (within 1e-9 relative), the exact preset value is sent and `custom_value` is
 * `null`; otherwise `custom_value` repeats the value.
 */
export function calibratedRequest(value: number): ScaleRequest {
  const preset = findPreset(value);
  if (preset) return { value: preset.value, custom_value: null, source: 'calibrated' };
  return { value, custom_value: value, source: 'calibrated' };
}
