export type Place = { top: number; left: number };
type Box = { top: number; bottom: number; left: number; right: number };
type Size = { width: number; height: number };
/** `gap`: between the button and the menu; `edge`: kept free at the edge of the window. Both from tokens (CSS). */
export type Spacing = { gap: number; edge: number };

/**
 * Where a menu goes: below its button and aligned with its right edge; upward when it does not fit below,
 * and aligned with its left edge when it does not fit on the left. Always inside the window.
 */
export function placeMenu(button: Box, menu: Size, view: Size, { gap, edge }: Spacing): Place {
  let top = button.bottom + gap;
  const above = button.top - gap - menu.height;
  if (top + menu.height > view.height - edge && above >= edge) top = above;
  let left = button.right - menu.width;
  if (left < edge) left = button.left;
  left = Math.max(edge, Math.min(left, view.width - edge - menu.width));
  top = Math.max(edge, Math.min(top, view.height - edge - menu.height));
  return { top, left };
}
