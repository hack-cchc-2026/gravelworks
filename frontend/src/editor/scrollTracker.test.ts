// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { createScrollTracker } from './scrollTracker';

/** Like a browser: keeps whole pixels only and clamps to the scrollable range. */
function fakeScroller(max = 1000) {
  let left = 0;
  let top = 0;
  const fix = (value: number) => Math.min(Math.max(Math.round(value), 0), max);
  return {
    get scrollLeft() {
      return left;
    },
    set scrollLeft(value: number) {
      left = fix(value);
    },
    get scrollTop() {
      return top;
    },
    set scrollTop(value: number) {
      top = fix(value);
    },
  };
}

describe('scroll tracker', () => {
  it('keeps the exact offset it wrote even if the browser rounds it', () => {
    const el = fakeScroller();
    const tracker = createScrollTracker();
    expect(tracker.write(el, { x: 120.4, y: 80.6 })).toEqual({ x: 120.4, y: 80.6 });
    expect(el.scrollLeft).toBe(120);
    expect(tracker.read(el)).toEqual({ x: 120.4, y: 80.6 });
  });

  it('adopts the offset of the element when the person scrolls', () => {
    const el = fakeScroller();
    const tracker = createScrollTracker();
    tracker.write(el, { x: 120.4, y: 80.6 });
    el.scrollTop = 300;
    expect(tracker.read(el)).toEqual({ x: 120.4, y: 300 });
  });

  it('adopts the offset of the element when the browser clamps the write', () => {
    const el = fakeScroller(500);
    const tracker = createScrollTracker();
    expect(tracker.write(el, { x: 730.2, y: -40 })).toEqual({ x: 500, y: 0 });
    expect(tracker.read(el)).toEqual({ x: 500, y: 0 });
  });

  it('starts from the offset of the element', () => {
    const el = fakeScroller();
    el.scrollLeft = 42;
    expect(createScrollTracker().read(el)).toEqual({ x: 42, y: 0 });
  });
});
