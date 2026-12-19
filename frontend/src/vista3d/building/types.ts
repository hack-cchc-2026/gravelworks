/**
 * Levels of a building (the 3D view in «Edificio» mode). A level is one floor plan: a sheet, optionally one zone of
 * it (a sheet can carry two plans), two reference points that tie it to the other levels, and its floor elevation.
 * Everything on the image is in normalized 0..1 coordinates, origin at the top left, like every shape of the app.
 */
import type { Point } from '../../api/types';
import type { Vec2 } from '../geometry';

/** A rectangle of the sheet image, normalized, with `x0 < x1` and `y0 < y1`. */
export type Zone = { x0: number; y0: number; x1: number; y1: number };

/**
 * One reference point: where an axis crossing common to every plan (eje 1/A, for example) sits on this sheet, and
 * where it sits in the building, in meters (x to the right, y down the sheet, like the plan). `building` null means
 * «the same as the first level»: for the first level itself, its own position on the plan.
 */
export type RefPoint = { image: Point; building: Vec2 | null };

export type Level = {
  id: string;
  name: string;
  pageId: string;
  /** Part of the sheet that belongs to this level; `null` is the whole sheet. */
  zone: Zone | null;
  /** Zero, one or two points. Only two align the level; with fewer it keeps the position of its sheet. */
  refs: RefPoint[];
  /** Elevation of the floor, in meters. */
  elevation: number;
  /**
   * Partidas the level lifts. `null` is every partida of its zone, except the ones another level of the same sheet
   * takes as its own (a roof drawn over the top floor, say). A list is only those partidas.
   */
  conditionIds: string[] | null;
};

export type LevelsState = { levels: Level[] };

export const EMPTY_LEVELS: LevelsState = { levels: [] };
