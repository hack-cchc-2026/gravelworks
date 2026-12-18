import type { ScreenPoint } from './fit';

type Scroller = { scrollLeft: number; scrollTop: number };

export type ScrollTracker = {
  /** Current offset: the exact one written last, or the element's if the person scrolled since. */
  read: (el: Scroller) => ScreenPoint;
  /** Scrolls the element and returns the offset that took effect. */
  write: (el: Scroller, target: ScreenPoint) => ScreenPoint;
};

/**
 * Browsers round scroll offsets to device pixels. The stage is drawn from this tracker
 * instead, which remembers the unrounded offset it wrote, so a long run of anchored zoom
 * steps does not accumulate the rounding and drift away from the pointer.
 */
export function createScrollTracker(): ScrollTracker {
  let exact: ScreenPoint | null = null;
  let seen: ScreenPoint = { x: 0, y: 0 };

  const read = (el: Scroller): ScreenPoint => {
    if (!exact) {
      exact = { x: el.scrollLeft, y: el.scrollTop };
    } else {
      // An offset different from the one left by the last write was moved by the person.
      if (el.scrollLeft !== seen.x) exact = { ...exact, x: el.scrollLeft };
      if (el.scrollTop !== seen.y) exact = { ...exact, y: el.scrollTop };
    }
    seen = { x: el.scrollLeft, y: el.scrollTop };
    return exact;
  };

  const write = (el: Scroller, target: ScreenPoint): ScreenPoint => {
    el.scrollLeft = target.x;
    el.scrollTop = target.y;
    seen = { x: el.scrollLeft, y: el.scrollTop };
    // More than a pixel away means the browser clamped the offset, not that it rounded it.
    exact = {
      x: Math.abs(seen.x - target.x) <= 1 ? target.x : seen.x,
      y: Math.abs(seen.y - target.y) <= 1 ? target.y : seen.y,
    };
    return exact;
  };

  return { read, write };
}
