/** What the head of the project needs to decide if the actions of a tab fit beside its name. All in pixels. */
export type FitInput = {
  /** The width of the head. */
  bar: number;
  /** The actions laid out on one line: the widths of its buttons and the gaps between them. `0` when there are none. */
  actions: number;
  /** What the name needs on one line, with the back button. */
  title: number;
  /** The most of the head that the name is promised: a longer name goes on two lines instead of asking for more. */
  titleCap: number;
  /** The gap between the name and the actions. */
  gap: number;
};

/**
 * Whether the actions fit on the same row as the name, which keeps at least the room it needs (up to `titleCap`).
 * When they do not, the head shows them in the ⋮ so the name is never the one that gives up its room.
 * Without a width to compare (the head has no layout yet) they fit: nothing is hidden for a number nobody measured.
 */
export function actionsFit({ bar, actions, title, titleCap, gap }: FitInput): boolean {
  if (bar <= 0 || actions <= 0) return true;
  return actions + Math.min(title, titleCap) + gap <= bar;
}

/** The width of a row of buttons laid out on one line: the widths of its items and the gap between each pair. */
export function rowWidth(widths: readonly number[], gap: number): number {
  const shown = widths.filter((width) => width > 0);
  return shown.reduce((sum, width) => sum + width, 0) + gap * Math.max(0, shown.length - 1);
}
