/**
 * Runs of the installations for the 3D view: the lines measured on the sheets of electrical, plumbing, gas... drawn as
 * thin tubes at a typical height. Pure: the sheet data and the alignments in, polylines in meters out.
 */
import type { Page, Shape } from '../api/types';
import { applySimilarity, IDENTITY, type Similarity } from '../vista3d/building/similarity';
import { metersPerPx } from './cruces';
import { DISCIPLINE_COLOR, isInstallation, type DisciplineId } from './disciplines';

export type Run = {
  id: string;
  discipline: DisciplineId;
  color: string;
  /** Points in meters of the building system (x right, y down the sheet, like the plan). */
  points: { x: number; y: number }[];
  /** Height of the tube over the floor of its level, in meters. */
  height: number;
};

export type RunSource = {
  page: Page;
  discipline: DisciplineId;
  shapes: readonly Shape[];
  /** From pixels of this sheet to pixels of the sheet the meters are read on. */
  toBase: Similarity;
  /** The sheet whose scale gives the meters (the architecture sheet of the level). */
  base: Page;
  /** Then moved by this (the level's own alignment); identity for a single sheet. */
  place?: Similarity;
  /** Added to the height: the elevation of the level. */
  elevation?: number;
  height: number;
};

/** The tubes of one sheet. Sheets that are not an installation, or whose base has no scale, give none. */
export function runsOf({ page, discipline, shapes, toBase, base, place = IDENTITY, elevation = 0, height }: RunSource): Run[] {
  const m = metersPerPx(base);
  if (!isInstallation(discipline) || m === null || !page.width_px || !page.height_px) return [];
  return shapes
    .filter((shape) => (shape.type === 'line' || shape.type === 'lineBezier') && shape.points.length >= 2)
    .map((shape) => ({
      id: `${page.id}:${shape.id}`,
      discipline,
      color: DISCIPLINE_COLOR[discipline],
      points: shape.points.map((p) => {
        const inBase = applySimilarity(toBase, { x: p.x * (page.width_px as number), y: p.y * (page.height_px as number) });
        return applySimilarity(place, { x: inBase.x * m, y: inBase.y * m });
      }),
      height: elevation + height,
    }));
}
