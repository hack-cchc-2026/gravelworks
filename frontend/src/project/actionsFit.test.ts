import { describe, expect, it } from 'vitest';
import { actionsFit, rowWidth } from './actionsFit';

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
