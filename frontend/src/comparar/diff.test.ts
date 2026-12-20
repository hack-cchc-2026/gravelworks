// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { Measurement, Shape, TakeoffResponse } from '../api/types';
import { MOCK_SEED, createMockClient } from '../api/mock';
import { CONDITIONS, PAGES } from '../itemizado/testData';
import { diffTakeoffs, hasChange, summarizeDiff } from './diff';

const shape = (id: string, conditionId: string): Shape => ({ id, page_id: 'x', condition_id: conditionId, type: 'line', points: [], meta: {}, z_index: 0 });
const measure = (conditionId: string, qkey: string, value: number | null): Measurement => ({ condition_id: conditionId, qkey, value, reason: value === null ? 'missing_scale' : null, warnings: [] });
const takeoff = (shapes: Shape[], measurements: Measurement[]): TakeoffResponse => ({ page: PAGES[0], shapes, measurements });

const MURO_LM = 'c-muro|lineLength.LM';

describe('diffTakeoffs', () => {
  it('states the difference with the quantities as shown, so it checks out by hand', () => {
    const before = takeoff([shape('1', 'c-muro')], [measure('c-muro', 'lineLength.LM', 52.3), measure('c-muro', 'surfaceAreaSingleSide.SM', 100)]);
    const after = takeoff([shape('2', 'c-muro')], [measure('c-muro', 'lineLength.LM', 57.1), measure('c-muro', 'surfaceAreaSingleSide.SM', 100)]);
    const rows = diffTakeoffs({ conditions: CONDITIONS, before, after, prices: { [MURO_LM]: 1000 } });

    const length = rows.find((row) => row.key === MURO_LM);
    expect(length).toMatchObject({ before: 52.3, after: 57.1, diff: 4.8, status: 'changed', effect: 4800 });
    expect(length?.percent).toBeCloseTo(9.178, 2);
    expect(rows.find((row) => row.qkey === 'surfaceAreaSingleSide.SM')).toMatchObject({ diff: 0, status: 'same', percent: 0 });
    expect(rows).toHaveLength(2);
  });

  it('tells apart a partida that appears or disappears', () => {
    const before = takeoff([shape('1', 'c-radier')], [measure('c-radier', 'areaNoBackouts.SM', 40.5)]);
    const after = takeoff([shape('2', 'c-cielo')], [measure('c-cielo', 'areaNoBackouts.SM', 12)]);
    const rows = diffTakeoffs({ conditions: CONDITIONS, before, after, prices: {} });

    expect(rows.find((row) => row.conditionId === 'c-radier')).toMatchObject({ status: 'removed', before: 40.5, after: 0, diff: -40.5, percent: -100 });
    expect(rows.find((row) => row.conditionId === 'c-cielo')).toMatchObject({ status: 'added', before: 0, after: 12, diff: 12, percent: null });
  });

  it('does not compare what the backend could not measure, and never makes it a zero', () => {
    const before = takeoff([shape('1', 'c-cielo')], [measure('c-cielo', 'areaNoBackouts.SM', null)]);
    const after = takeoff([shape('2', 'c-cielo')], [measure('c-cielo', 'areaNoBackouts.SM', 12)]);
    const [row] = diffTakeoffs({ conditions: CONDITIONS, before, after, prices: { 'c-cielo|areaNoBackouts.SM': 10 } });
    expect(row).toMatchObject({ status: 'pending', before: null, after: 12, diff: null, percent: null, effect: null });
  });

  it('gives no effect on cost without a price', () => {
    const before = takeoff([shape('1', 'c-radier')], [measure('c-radier', 'areaNoBackouts.SM', 40)]);
    const after = takeoff([shape('2', 'c-radier')], [measure('c-radier', 'areaNoBackouts.SM', 45)]);
    const [row] = diffTakeoffs({ conditions: CONDITIONS, before, after, prices: {} });
    expect(row).toMatchObject({ diff: 5, price: undefined, effect: null });
  });
});

describe('summarizeDiff and hasChange', () => {
  it('adds the effects, counts what moved and what has no price', () => {
    const before = takeoff([shape('1', 'c-muro'), shape('3', 'c-radier')], [
      measure('c-muro', 'lineLength.LM', 10),
      measure('c-muro', 'surfaceAreaSingleSide.SM', 20),
      measure('c-radier', 'areaNoBackouts.SM', 40),
    ]);
    const after = takeoff([shape('2', 'c-muro'), shape('4', 'c-cielo')], [
      measure('c-muro', 'lineLength.LM', 12),
      measure('c-muro', 'surfaceAreaSingleSide.SM', 20),
      measure('c-cielo', 'areaNoBackouts.SM', 5),
    ]);
    const rows = diffTakeoffs({ conditions: CONDITIONS, before, after, prices: { [MURO_LM]: 100, 'c-radier|areaNoBackouts.SM': 10 } });
    const summary = summarizeDiff(rows);

    // +2 m of muro at 100, -40 m2 of radier at 10; the cielo that appears has no price.
    expect(summary).toEqual({ effect: 200 - 400, changedRows: 1, addedRows: 1, removedRows: 1, unpricedRows: 1, pendingRows: 0 });
    expect(rows.filter(hasChange)).toHaveLength(3);
  });
});

describe('the building of the mock, rev. A against rev. B', () => {
  it('shows the longer partition, the extra column and the two fixtures fewer', async () => {
    const api = createMockClient({ seed: true });
    const [a, b] = MOCK_SEED.buildingPageIds;
    const projectId = MOCK_SEED.buildingProjectId;
    const conditions = await api.listConditions(projectId);
    const rows = diffTakeoffs({ conditions, before: await api.getTakeoff(a), after: await api.getTakeoff(b), prices: {} });
    const by = (name: string, qkey: string) => rows.find((row) => row.name.startsWith(name) && row.qkey === qkey);

    const partition = by('Tabique', 'lineLength.LM');
    expect(partition).toMatchObject({ diff: 4.8, status: 'changed' });
    expect(partition?.before).toBeCloseTo(52.3, 2);
    expect(partition?.after).toBeCloseTo(57.1, 2);
    expect(by('Pilar', 'count.EA')).toMatchObject({ before: 10, after: 11, diff: 1, status: 'changed' });
    expect(by('Artefactos', 'count.EA')).toMatchObject({ before: 24, after: 22, diff: -2, status: 'changed' });
  });
});
