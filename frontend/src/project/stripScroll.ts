/** A piece of a strip that scrolls sideways, in the coordinates of its content: where it starts and where it ends. */
export type Span = { start: number; end: number };

/**
 * Where a strip that scrolls sideways has to be (its scrollLeft) so that `keep` is in view, moving it as little as it
 * can, like scrollIntoView with inline 'nearest'. A piece wider than the strip starts at its start. `margin` is the room
 * left at the edge of the strip, so the piece is not pressed against it.
 */
export function stripScrollLeft(keep: Span, scrollLeft: number, width: number, margin = 0): number {
  const start = keep.start - margin;
  const end = keep.end + margin;
  if (end - start > width || start < scrollLeft) return start;
  if (end > scrollLeft + width) return end - width;
  return scrollLeft;
}

/** The span of `element` inside `strip`, in the coordinates of the strip's content. */
export function spanIn(strip: HTMLElement, element: HTMLElement): Span {
  const box = strip.getBoundingClientRect();
  const rect = element.getBoundingClientRect();
  const start = rect.left - box.left - strip.clientLeft + strip.scrollLeft;
  return { start, end: start + rect.width };
}
