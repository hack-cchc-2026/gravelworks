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

/** What the head needs to decide where the filters of a tab go. All in pixels; a part that is not there is `0`. */
export type FiltersInput = {
  /** The row of the navigation: its width, and what the stages and all the tabs take on it. */
  navRow: number;
  navUsed: number;
  /** The first row of the head: its width, what the name needs on one line, the note and the actions. */
  bar: number;
  title: number;
  note: number;
  actions: number;
  /** The filters laid out on one line. */
  filters: number;
  gap: number;
};

/**
 * Whether the filters go up to the row of the name. They stay at the end of the row of the tabs when they fit there; when
 * they do not, they go up only if the name still fits on one line beside the note, the filters and the actions. Otherwise
 * they stay below, on a line of their own: the name never wraps to make room for them.
 */
export function filtersGoUp({ navRow, navUsed, bar, title, note, actions, filters, gap }: FiltersInput): boolean {
  if (navRow <= 0 || bar <= 0 || filters <= 0) return false;
  if (navUsed + gap + filters <= navRow) return false;
  return rowWidth([title, note, filters, actions], gap) <= bar;
}
