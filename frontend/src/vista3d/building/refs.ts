import type { Page, Point } from '../../api/types';
import { liftSheet, type Vec2 } from '../geometry';
import type { Level, RefPoint } from './types';

/** Size of the sheet in meters, or `null` without scale or size. */
export const sheetMeters = (page: Page | undefined) => (page ? liftSheet(page, [], []).sheet : null);

/** The image point in meters of its sheet. */
const planOf = (page: Page | undefined, p: Point): Vec2 | null => {
  const sheet = sheetMeters(page);
  return sheet ? { x: p.x * sheet.width, y: p.y * sheet.depth } : null;
};

/** Where the reference point `index` goes when its coordinates are left empty: see `RefPoint`. */
export function inheritedTarget(index: number, levelIndex: number, levels: Level[], pages: Page[], draftPage: Page | undefined, draftRef: RefPoint | undefined): Vec2 | null {
  if (levelIndex === 0) return draftRef ? planOf(draftPage, draftRef.image) : null;
  const first = levels[0];
  const ref = first?.refs[index];
  if (!ref) return null;
  return ref.building ?? planOf(pages.find((page) => page.id === first.pageId), ref.image);
}
