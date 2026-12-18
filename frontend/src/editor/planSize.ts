import type { Page } from '../api/types';
import type { Size } from './fit';

/**
 * Size of the sheet in pixels of the original image: the page's if it has both sides,
 * otherwise the image's own. `null` when neither has a width and a height above zero;
 * there is nothing to fit then, and the viewer says so instead of drawing an empty canvas.
 */
export function planSize(
  page: Pick<Page, 'width_px' | 'height_px'>,
  image: Pick<HTMLImageElement, 'naturalWidth' | 'naturalHeight'>,
): Size | null {
  const candidates: Size[] = [
    { width: page.width_px ?? 0, height: page.height_px ?? 0 },
    { width: image.naturalWidth, height: image.naturalHeight },
  ];
  return candidates.find((size) => size.width > 0 && size.height > 0) ?? null;
}
