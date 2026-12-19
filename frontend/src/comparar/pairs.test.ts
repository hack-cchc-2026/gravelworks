import { describe, expect, it } from 'vitest';
import type { Page } from '../api/types';
import { proposePair, sheetCode, sheetRevision } from './pairs';

const page = (id: string, name: string): Page => ({
  id,
  project_id: 'p',
  page_number: 1,
  name,
  status: 'ready',
  width_px: 100,
  height_px: 100,
  dpi: 100,
  scale: null,
  image_url: '',
});

describe('sheetCode and sheetRevision', () => {
  it('reads the code as the first word, in lower case', () => {
    expect(sheetCode('A-101 Planta piso tipo (rev. A)')).toBe('a-101');
    expect(sheetCode('  E-201   Fundaciones ')).toBe('e-201');
    expect(sheetCode('')).toBe('');
  });

  it('reads the revision from "(rev. B)", "rev C" or nothing', () => {
    expect(sheetRevision('A-101 Planta (rev. B)')).toBe('b');
    expect(sheetRevision('A-101 Planta Rev 2')).toBe('2');
    expect(sheetRevision('A-101 Planta')).toBeNull();
  });
});

describe('proposePair', () => {
  it('pairs the two revisions that share a code, old first', () => {
    const pair = proposePair([page('a', 'A-101 Planta (rev. A)'), page('b', 'A-101 Planta (rev. B)'), page('e', 'E-201 Fundaciones')]);
    expect(pair).toMatchObject({ sameCode: true });
    expect([pair?.before.id, pair?.after.id]).toEqual(['a', 'b']);
  });

  it('orders by revision, not by position', () => {
    const pair = proposePair([page('b', 'A-101 (rev. B)'), page('a', 'A-101 (rev. A)')]);
    expect([pair?.before.id, pair?.after.id]).toEqual(['a', 'b']);
  });

  it('takes the two latest of three revisions', () => {
    const pair = proposePair([page('a', 'A-101 (rev. A)'), page('b', 'A-101 (rev. B)'), page('c', 'A-101 (rev. C)')]);
    expect([pair?.before.id, pair?.after.id]).toEqual(['b', 'c']);
  });

  it('keeps the order of the sheets when the revisions are not written', () => {
    const pair = proposePair([page('x', 'A-101 Planta'), page('y', 'A-101 Planta nueva')]);
    expect([pair?.before.id, pair?.after.id]).toEqual(['x', 'y']);
  });

  it('skips a code that appears once and finds the one that repeats', () => {
    const pair = proposePair([page('e', 'E-201 Fundaciones'), page('a', 'A-101 (rev. A)'), page('b', 'A-101 (rev. B)')]);
    expect([pair?.before.id, pair?.after.id]).toEqual(['a', 'b']);
  });

  it('falls back to the first two sheets when no code repeats', () => {
    const pair = proposePair([page('a', 'A-101 Planta'), page('b', 'A-102 Techumbre')]);
    expect(pair).toMatchObject({ sameCode: false });
    expect([pair?.before.id, pair?.after.id]).toEqual(['a', 'b']);
  });

  it('has no pair with fewer than two sheets', () => {
    expect(proposePair([])).toBeNull();
    expect(proposePair([page('a', 'A-101')])).toBeNull();
  });
});
