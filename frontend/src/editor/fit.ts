export type Size = { width: number; height: number };

/** A position in screen pixels (container, stage or fitted plan), as opposed to a normalized `Point`. */
export type ScreenPoint = { x: number; y: number };

/** Where the whole sheet sits inside the container at zoom 1, in container pixels. */
export type FitRect = { offset: ScreenPoint; width: number; height: number };

/*
 * The fitted sheet uses the canvas and keeps clear only of the plan toolbar. These follow
 * tokens.css: --editor-gap (16) is the toolbar's top offset and the margin to every other
 * edge, --control-height (40) is the toolbar's height, --space-2 (8) the gap under it.
 */
const TOOLBAR_TOP = 16;
const TOOLBAR_HEIGHT = 40;
const TOOLBAR_GAP = 8;

/** Band kept free at the top: the plan toolbar, from the canvas edge to a small gap under it. */
export const FIT_TOP = TOOLBAR_TOP + TOOLBAR_HEIGHT + TOOLBAR_GAP;
/** Margin kept free at the bottom and on both sides. */
export const FIT_EDGE = 16;

/**
 * Scales the image to the free area of the container, whichever side limits, and centres
 * it in that area: below the toolbar band, inside the margin of the other three edges.
 */
export function fitPlan(container: Size, image: Size): FitRect {
  if (!(image.width > 0 && image.height > 0 && container.width > 0)) {
    return { offset: { x: container.width / 2, y: container.height / 2 }, width: 0, height: 0 };
  }
  // A container too small for the margins leaves no room: fit to 1 px instead of failing.
  const area = {
    width: Math.max(container.width - 2 * FIT_EDGE, 1),
    height: Math.max(container.height - FIT_TOP - FIT_EDGE, 1),
  };
  const factor = Math.min(area.width / image.width, area.height / image.height);
  const width = image.width * factor;
  const height = image.height * factor;
  return {
    offset: { x: FIT_EDGE + (area.width - width) / 2, y: FIT_TOP + (area.height - height) / 2 },
    width,
    height,
  };
}
