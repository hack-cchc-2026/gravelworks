export type Size = { width: number; height: number };

/** A position in screen pixels (container, stage or fitted plan), as opposed to a normalized `Point`. */
export type ScreenPoint = { x: number; y: number };

/** Where the whole sheet sits inside the container at zoom 1, in container pixels. */
export type FitRect = { offset: ScreenPoint; width: number; height: number };

/*
 * The fitted sheet uses the canvas and keeps clear of the plan rail on the right and of the
 * panel's edge tab on the left. These follow tokens.css: --editor-inset-x (--header-gutter, 24)
 * is the rail's margin to the right edge, --editor-gap (16) the margin kept at the top and the
 * bottom, --editor-pill-height (40) the width of the rail,
 * --editor-edge-tab-width (28) the width of the tab, --space-2 (8) the gap left beside each.
 * The top and bottom keep only the margin: the corners hold small pieces that a centred sheet
 * seldom reaches.
 */
const INSET_X = 24;
const GAP = 16;
const PILL = 40;
const EDGE_TAB = 28;
const CLEARANCE = 8;

/** Band kept free on the right: the plan rail and a small gap beside it. */
export const FIT_RIGHT = INSET_X + PILL + CLEARANCE;
/** Band kept free on the left: the panel's edge tab and a small gap beside it. */
export const FIT_LEFT = EDGE_TAB + CLEARANCE;
/** Margins kept free on the top and the bottom. */
export const FIT_TOP = GAP;
export const FIT_BOTTOM = GAP;

/**
 * Scales the image to the free area of the container, whichever side limits, and centres
 * it in that area: left of the plan rail, inside the margins of the other edges.
 */
export function fitPlan(container: Size, image: Size): FitRect {
  if (!(image.width > 0 && image.height > 0 && container.width > 0)) {
    return { offset: { x: container.width / 2, y: container.height / 2 }, width: 0, height: 0 };
  }
  // A container too small for the margins leaves no room: fit to 1 px instead of failing.
  const area = {
    width: Math.max(container.width - FIT_LEFT - FIT_RIGHT, 1),
    height: Math.max(container.height - FIT_TOP - FIT_BOTTOM, 1),
  };
  const factor = Math.min(area.width / image.width, area.height / image.height);
  const width = image.width * factor;
  const height = image.height * factor;
  return {
    offset: { x: FIT_LEFT + (area.width - width) / 2, y: FIT_TOP + (area.height - height) / 2 },
    width,
    height,
  };
}
