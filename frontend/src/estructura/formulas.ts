/**
 * Pure formulas of the pre-design. Lengths in m, loads in kPa (kN/m²), forces in kN, stresses in kPa.
 * They estimate quantities; none of them is a design check.
 */

/** Rounds up to a multiple of `step` (5 cm, 1 cm), ignoring float noise. */
export function roundUp(value: number, step: number): number {
  const rounded = Math.ceil(value / step - 1e-9) * step;
  return Math.round(rounded * 1e6) / 1e6;
}

export type Use = 'vivienda' | 'oficina';

export type Loads = {
  /** Self weight of the slab. */
  selfWeight: number;
  finishes: number;
  live: number;
  /** Dead load: self weight + finishes. */
  dead: number;
  /** Service load: dead + live. */
  service: number;
};

/** Loads per m² of slab, in kPa. */
export function slabLoads(thickness: number, live: number, density: number, finishes: number): Loads {
  const selfWeight = density * thickness;
  const dead = selfWeight + finishes;
  return { selfWeight, finishes, live, dead, service: dead + live };
}

/** Slab thickness from the span: span / divisor (L/30 to L/35 for a slab on walls or beams), up to 1 cm, not below the minimum. */
export function slabThickness(span: number, divisor: number, minimum: number): number {
  if (!(span > 0) || !(divisor > 0)) return minimum;
  return Math.max(minimum, roundUp(span / divisor, 0.01));
}

export type Beam = { height: number; width: number; stem: number };

/** Beam from the span: total height = span / divisor (L/10 to L/12) up to 5 cm; the stem is what hangs under the slab. */
export function beamSection(span: number, divisor: number, widthRatio: number, minWidth: number, slab: number): Beam {
  const height = roundUp(span / divisor, 0.05);
  const width = Math.max(minWidth, roundUp(height * widthRatio, 0.05));
  return { height, width, stem: Math.max(0, height - slab) };
}

/**
 * Columns per level by tributary area: the part of the floor that no wall carries (a wall carries a strip of half the
 * span) divided by the tributary area of one column.
 */
export function columnsPerLevel(levelArea: number, wallLengthPerLevel: number, span: number, tributary: number): number {
  if (!(tributary > 0)) return 0;
  const remaining = Math.max(0, levelArea - wallLengthPerLevel * (span / 2));
  return Math.max(0, Math.ceil(remaining / tributary - 1e-9)) || 0;
}

/** Side of a square column: service axial load / (ratio x f'c), up to 5 cm, not below the minimum. `fc` in MPa, `axial` in kN. */
export function columnSide(axial: number, fc: number, stressRatio: number, minSide: number): number {
  const allowable = stressRatio * fc * 1000; // kPa
  if (!(allowable > 0)) return minSide;
  return Math.max(minSide, roundUp(Math.sqrt(axial / allowable), 0.05));
}

export type Strip = { width: number; height: number };

/**
 * Strip footing under a wall. `line` is the service load per m of wall (kN/m); the width is that load, times the
 * self-weight factor, over the allowable stress of the soil. The height is the larger of the minimum and the overhang.
 */
export function stripFooting(line: number, soilStress: number, wallThickness: number, factor: number, minWidth: number, minHeight: number): Strip {
  const width = Math.max(minWidth, roundUp((line * factor) / soilStress, 0.05));
  const overhang = Math.max(0, (width - wallThickness) / 2);
  return { width, height: Math.max(minHeight, roundUp(overhang, 0.05)) };
}

export type Pad = { side: number; height: number };

/** Square pad under a column: the side is the root of (axial load x factor / allowable stress). */
export function padFooting(axial: number, soilStress: number, columnSide_: number, factor: number, minSide: number, minHeight: number): Pad {
  const side = Math.max(minSide, roundUp(Math.sqrt((axial * factor) / soilStress), 0.05));
  const overhang = Math.max(0, (side - columnSide_) / 2);
  return { side, height: Math.max(minHeight, roundUp(overhang, 0.05)) };
}

/** Concrete wall: gross area less the openings, times the thickness. */
export function wallVolume(length: number, height: number, thickness: number, openingsPct: number): number {
  return length * height * (1 - openingsPct / 100) * thickness;
}
