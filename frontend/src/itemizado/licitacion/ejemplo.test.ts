// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { createMockClient, MOCK_SEED } from '../../api/mock';
import { buildRows } from '../rows';
import { lineOf, totalsOf } from './compute';
import exampleCsv from './ejemplo.csv?raw';
import { buildState, readDraft } from './importer';
import { candidatesOf } from './match';

describe('ejemplo.csv with Edificio Las Araucarias', () => {
  it('is read with its header and chapter titles, and the proposals are the expected ones', async () => {
    const api = createMockClient({ seed: true });
    const id = MOCK_SEED.buildingProjectId;
    const [conditions, totals, pages] = await Promise.all([api.listConditions(id), api.listQuantities(id), api.listPages(id)]);
    const ready = pages.filter((page) => page.status === 'ready');
    const takeoffs = new Map(await Promise.all(ready.map(async (page) => [page.id, await api.getTakeoff(page.id)] as const)));
    const rows = buildRows({ conditions, totals, pages: ready, takeoffs });

    const draft = readDraft(exampleCsv);
    expect(draft?.hasHeader).toBe(true);
    expect(draft?.map).toEqual({ item: 0, description: 1, unit: 2, quantity: 3 });
    const state = buildState(draft!, candidatesOf(rows));

    expect(state.rows.filter((row) => row.title).map((row) => row.description)).toEqual(['OBRA GRUESA', 'TERMINACIONES', 'INSTALACIONES']);
    const chosen = Object.fromEntries(state.rows.filter((row) => !row.title).map((row) => [row.item, state.links[row.id]?.kind === 'row' ? (state.links[row.id] as { key: string }).key.split('|')[1] : null]));
    // Every key is `<conditionId>|<qkey>`; the qkey tells which quantity the row got.
    expect(chosen).toMatchObject({
      '1.1': 'volume.M3',
      '1.2': 'surfaceAreaSingleSide.SM',
      '1.3': 'areaBackouts.SM',
      '1.4': 'volume.M3',
      '1.5': 'areaNoBackouts.SM',
      '1.6': 'count.EA',
      '1.7': null,
      '2.1': 'surfaceAreaBothSides.SM',
      '2.2': 'count.EA',
      '2.3': null,
      '2.4': null,
      '3.1': 'count.EA',
      '3.2': null,
      '3.3': null,
    });

    const items = new Map(rows.map((row) => [row.key, row]));
    const lines = state.rows.map((row) => lineOf(row, state, items, {}));
    expect(lines.filter((line) => line.bigDifference).map((line) => line.row.item)).toEqual(['1.2', '3.1']);
    expect(totalsOf(lines)).toMatchObject({ priced: 14, linked: 9, unlinked: 5 });
  });
});
