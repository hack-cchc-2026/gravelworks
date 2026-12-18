import type { MouseEvent } from 'react';

/**
 * For `onMouseDown` of the floating buttons: a click with the mouse does not move the
 * focus to the button, so the space bar keeps panning instead of pressing it again.
 * The keyboard still reaches the button with Tab.
 */
export function keepFocus(event: MouseEvent) {
  event.preventDefault();
}
