// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { actionsFit, filtersGoUp, rowWidth } from './actionsFit';

const base = { bar: 1224, actions: 750, title: 317, titleCap: 352, gap: 12 };

describe('actionsFit', () => {
  it('fits when the actions and the name share the row', () => {
    expect(actionsFit(base)).toBe(true);
  });

  it('does not fit when the actions would take the room the name is promised', () => {
    expect(actionsFit({ ...base, bar: 1000 })).toBe(false);
    expect(actionsFit({ ...base, bar: 900, title: 245 })).toBe(false);
  });

  it('a short name leaves more room to the actions than a long one', () => {
    expect(actionsFit({ ...base, bar: 1000, title: 120 })).toBe(true);
    expect(actionsFit({ ...base, bar: 1000, title: 500 })).toBe(false);
  });

  it('keeps for a long name only what it is promised, and the rest goes on two lines', () => {
    // 750 + 352 + 12 = 1114: a name of 900 px asks for no more than the cap.
    expect(actionsFit({ ...base, bar: 1114, title: 900 })).toBe(true);
    expect(actionsFit({ ...base, bar: 1113, title: 900 })).toBe(false);
  });

  it('fits when there is nothing to measure: no layout, or no actions', () => {
    expect(actionsFit({ ...base, bar: 0 })).toBe(true);
    expect(actionsFit({ ...base, actions: 0, bar: 200 })).toBe(true);
  });
});

describe('rowWidth', () => {
  it('adds the buttons and the gaps between them', () => {
    expect(rowWidth([100, 50, 80], 8)).toBe(246);
  });

  it('leaves out what is not shown', () => {
    expect(rowWidth([100, 0, 80], 8)).toBe(188);
    expect(rowWidth([], 8)).toBe(0);
  });
});

describe('filtersGoUp', () => {
  const base = { navRow: 1200, navUsed: 900, bar: 1200, title: 300, note: 0, actions: 0, filters: 250, gap: 12 };

  it('keeps the filters in the row of the tabs when they fit there', () => {
    expect(filtersGoUp(base)).toBe(false);
  });

  it('moves them up beside the name when the tabs leave no room and the name still fits on one line', () => {
    expect(filtersGoUp({ ...base, navUsed: 1000 })).toBe(true);
  });

  it('leaves them below when going up would wrap the name', () => {
    // Versiones at 1280 with a long name: name 520 + note 140 + two sheet selects 560 + gaps > 1200.
    expect(filtersGoUp({ ...base, navUsed: 1000, title: 520, note: 140, filters: 560 })).toBe(false);
  });

  it('counts the actions and the gaps between the parts that are there', () => {
    expect(filtersGoUp({ ...base, navUsed: 1000, title: 600, filters: 300, actions: 276 })).toBe(true); // 600+300+276+2×12 = 1200
    expect(filtersGoUp({ ...base, navUsed: 1000, title: 600, filters: 300, actions: 277 })).toBe(false);
  });

  it('does nothing without a layout to measure', () => {
    expect(filtersGoUp({ ...base, navRow: 0, navUsed: 1000 })).toBe(false);
    expect(filtersGoUp({ ...base, filters: 0, navUsed: 1000 })).toBe(false);
  });
});
