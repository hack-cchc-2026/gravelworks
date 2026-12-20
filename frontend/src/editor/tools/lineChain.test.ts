// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { Shape } from '../../api/types';
import { chainSegments, chainShapes, countShape, dropLastPoint, extendChain, nextZIndex } from './lineChain';

const A = { x: 0.1, y: 0.1 };
const B = { x: 0.5, y: 0.1 };
const C = { x: 0.5, y: 0.6 };

function ids() {
  let n = 0;
  return () => `id-${(n += 1)}`;
}

describe('line chain', () => {
  it('starts with the first click and adds a segment from the last point on each click', () => {
    let chain = extendChain(null, 'wall', A);
    expect(chainSegments(chain)).toEqual([]);
    chain = extendChain(chain, 'wall', B);
    chain = extendChain(chain, 'wall', C);
    expect(chainSegments(chain)).toEqual([
      [A, B],
      [B, C],
    ]);
  });

  it('starts a new chain for another partida', () => {
    const chain = extendChain(extendChain(null, 'wall', A), 'pipe', B);
    expect(chain).toEqual({ conditionId: 'pipe', points: [B] });
  });

  it('drops the last point, and an empty chain is no chain', () => {
    const chain = extendChain(extendChain(null, 'wall', A), 'wall', B);
    expect(dropLastPoint(chain)).toEqual({ conditionId: 'wall', points: [A] });
    expect(dropLastPoint(dropLastPoint(chain))).toBeNull();
    expect(dropLastPoint(null)).toBeNull();
  });

  it('saves one 2-point line per segment, with client ids, page, partida and z_index', () => {
    const chain = extendChain(extendChain(extendChain(null, 'wall', A), 'wall', B), 'wall', C);
    const shapes = chainShapes(chain, { pageId: 'p1', zIndex: 7, newId: ids() });
    expect(shapes).toEqual<Shape[]>([
      { id: 'id-1', page_id: 'p1', condition_id: 'wall', type: 'line', points: [A, B], meta: {}, z_index: 7 },
      { id: 'id-2', page_id: 'p1', condition_id: 'wall', type: 'line', points: [B, C], meta: {}, z_index: 7 },
    ]);
  });

  it('saves nothing for a chain of a single point', () => {
    expect(chainShapes(extendChain(null, 'wall', A), { pageId: 'p1', zIndex: 0, newId: ids() })).toEqual([]);
    expect(chainShapes(null, { pageId: 'p1', zIndex: 0, newId: ids() })).toEqual([]);
  });
});

describe('countShape', () => {
  it('is a countItem of one point', () => {
    expect(countShape('lamps', A, { pageId: 'p1', zIndex: 2, newId: ids() })).toEqual({
      id: 'id-1',
      page_id: 'p1',
      condition_id: 'lamps',
      type: 'countItem',
      points: [A],
      meta: {},
      z_index: 2,
    });
  });
});

describe('nextZIndex', () => {
  it('is one above the highest, or 0 on an empty sheet', () => {
    expect(nextZIndex([])).toBe(0);
    expect(nextZIndex([countShape('c', A, { pageId: 'p', zIndex: 4, newId: ids() })])).toBe(5);
  });
});
