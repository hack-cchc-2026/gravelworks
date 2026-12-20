import type { Page } from '../../api';

/** Paper sizes in millimetres, short side first. A plan printed on one of them at real size can use a known scale. */
const STANDARD_SHEETS: ReadonlyArray<{ name: string; short: number; long: number }> = [
  { name: 'A4', short: 210, long: 297 },
  { name: 'A3', short: 297, long: 420 },
  { name: 'A2', short: 420, long: 594 },
  { name: 'A1', short: 594, long: 841 },
  { name: 'A0', short: 841, long: 1189 },
  { name: 'Carta', short: 216, long: 279 },
  { name: 'Oficio', short: 216, long: 330 },
  { name: 'Tabloide', short: 279, long: 432 },
  { name: 'ARCH D', short: 610, long: 914 },
  { name: 'ARCH E', short: 914, long: 1219 },
];

/** How far a side may be from the standard and still count as it: 2 %, for PDF margins and rounding. */
const TOLERANCE = 0.02;

export type Paper = { widthMm: number; heightMm: number; standard: string | null };

/** The paper of the sheet from its pixels and dpi; `null` when the backend did not give them. */
export function paperOf(page: Pick<Page, 'width_px' | 'height_px' | 'dpi'>): Paper | null {
  const { width_px: width, height_px: height, dpi } = page;
  if (!width || !height || !dpi || width <= 0 || height <= 0 || dpi <= 0) return null;
  const widthMm = (width / dpi) * 25.4;
  const heightMm = (height / dpi) * 25.4;
  const short = Math.min(widthMm, heightMm);
  const long = Math.max(widthMm, heightMm);
  const near = (value: number, target: number) => Math.abs(value - target) <= target * TOLERANCE;
  const standard = STANDARD_SHEETS.find((sheet) => near(short, sheet.short) && near(long, sheet.long))?.name ?? null;
  return { widthMm: Math.round(widthMm), heightMm: Math.round(heightMm), standard };
}

/**
 * Whether a known scale («1:100») can be trusted on this sheet. A PDF whose page is not a standard paper was
 * exported cropped or resized, so «1:100» on its paper gives wrong lengths: it has to be calibrated with a dimension.
 */
export function knownScaleIsRisky(page: Pick<Page, 'width_px' | 'height_px' | 'dpi'>): boolean {
  const paper = paperOf(page);
  return paper !== null && paper.standard === null;
}
