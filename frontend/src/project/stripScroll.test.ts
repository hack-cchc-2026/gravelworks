// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { stripScrollLeft } from './stripScroll';

describe('stripScrollLeft', () => {
  it('stays where it is when the piece already shows', () => {
    expect(stripScrollLeft({ start: 40, end: 100 }, 20, 300)).toBe(20);
  });

  it('moves right only as far as the piece needs', () => {
    expect(stripScrollLeft({ start: 500, end: 580 }, 0, 300)).toBe(280);
  });

  it('moves left to a piece cut off at the start', () => {
    expect(stripScrollLeft({ start: 100, end: 180 }, 150, 300)).toBe(100);
  });

  it('starts a piece wider than the strip at its start', () => {
    expect(stripScrollLeft({ start: 50, end: 450 }, 200, 300)).toBe(50);
  });

  it('leaves the margin between the piece and the edge', () => {
    expect(stripScrollLeft({ start: 500, end: 580 }, 0, 300, 4)).toBe(284);
    expect(stripScrollLeft({ start: 100, end: 180 }, 150, 300, 4)).toBe(96);
  });
});
