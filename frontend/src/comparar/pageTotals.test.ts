// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { CONDITIONS, PAGES, TAKEOFFS } from '../itemizado/testData';
import { totalsOfSheets } from './pageTotals';

const takeoffs = new Map(Object.entries(TAKEOFFS));
const totalOf = (totals: ReturnType<typeof totalsOfSheets>, key: string) => totals.find((t) => `${t.condition_id}|${t.qkey}` === key);

describe('totalsOfSheets', () => {
  it('adds the measurements of the given sheets only', () => {
    const totals = totalsOfSheets(CONDITIONS, [PAGES[0]], takeoffs);
    expect(totalOf(totals, 'c-muro|lineLength.LM')).toMatchObject({ total: 100, measured_pages: 1, unmeasured_pages: 0 });
    expect(totalOf(totals, 'c-radier|areaNoBackouts.SM')).toMatchObject({ total: 40.5 });
  });

  it('is zero where no given sheet draws the partida, and unmeasured (not zero) where its scale is missing', () => {
    expect(totalOf(totalsOfSheets(CONDITIONS, [PAGES[1]], takeoffs), 'c-muro|lineLength.LM')).toMatchObject({ total: 0 });
    expect(totalOf(totalsOfSheets(CONDITIONS, [PAGES[1]], takeoffs), 'c-cielo|areaNoBackouts.SM')).toMatchObject({ total: null, unmeasured_pages: 1 });
  });

  it('does not count a sheet whose takeoff is not here', () => {
    const totals = totalsOfSheets(CONDITIONS, [PAGES[0]], new Map());
    expect(totalOf(totals, 'c-muro|lineLength.LM')).toMatchObject({ total: 0, measured_pages: 0 });
  });
});
