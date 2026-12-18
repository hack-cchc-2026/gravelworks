export type Size = { width: number; height: number };

/** A position in screen pixels (container, stage or fitted plan), as opposed to a normalized `Point`. */
export type ScreenPoint = { x: number; y: number };

/** Where the whole sheet sits inside the container at zoom 1, in container pixels. */
export type FitRect = { offset: ScreenPoint; width: number; height: number };

/** Free space kept above and below the sheet, so the floating toolbar does not cover it. */
export const FIT_MARGIN = 64;

/**
 * Scales the image to the container, whichever side limits, and centres it.
 * The margin is vertical only: a width-limited sheet may touch the sides.
 */
export function fitPlan(container: Size, image: Size): FitRect {
  if (!(image.width > 0 && image.height > 0 && container.width > 0)) {
    return { offset: { x: container.width / 2, y: container.height / 2 }, width: 0, height: 0 };
  }
  // A container of 128 px or less leaves no room: fit to 1 px instead of failing.
  const availableHeight = Math.max(container.height - 2 * FIT_MARGIN, 1);
  const factor = Math.min(container.width / image.width, availableHeight / image.height);
  const width = image.width * factor;
  const height = image.height * factor;
  return {
    offset: { x: (container.width - width) / 2, y: (container.height - height) / 2 },
    width,
    height,
  };
}
