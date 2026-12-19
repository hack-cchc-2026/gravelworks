export type Size = { width: number; height: number };

/** A position in screen pixels (container, stage or fitted plan), as opposed to a normalized `Point`. */
export type ScreenPoint = { x: number; y: number };

/** Where the whole sheet sits inside the container at zoom 1, in container pixels. */
export type FitRect = { offset: ScreenPoint; width: number; height: number };

/*
 * The fitted sheet uses the canvas and keeps clear only of what floats on its edges. These
 * follow tokens.css: --editor-gap (16) is the margin of every floating piece to the edge,
 * --editor-pill-height (40) the height of the toolbar and the width of the zoom rail,
 * --editor-edge-tab-width (20) the tab of the side panel, --space-2 (8) the gap left beside them.
 */
const GAP = 16;
const PILL = 40;
const EDGE_TAB = 20;
const CLEARANCE = 8;

/** Band kept free at the top: the plan toolbar, from the canvas edge to a small gap under it. */
export const FIT_TOP = GAP + PILL + CLEARANCE;
/** Band kept free on the right: the zoom rail and a small gap beside it. */
export const FIT_RIGHT = GAP + PILL + CLEARANCE;
/** Band kept free on the left: the tab that hides and shows the side panel. */
export const FIT_LEFT = EDGE_TAB + CLEARANCE;
/** Margin kept free at the bottom. */
export const FIT_BOTTOM = GAP;

/**
 * Scales the image to the free area of the container, whichever side limits, and centres
 * it in that area: below the toolbar, left of the zoom rail, right of the panel tab, above
 * the bottom margin.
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
