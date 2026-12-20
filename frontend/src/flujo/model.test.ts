// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { buildFlujo, cumulativeProgress, DEFAULT_PARAMS, monthLabel, parseWhole, returnMonthOf, type FlujoParams } from './model';

const params = (patch: Partial<FlujoParams> = {}): FlujoParams => ({ ...DEFAULT_PARAMS, ...patch });
const estados = (plan: ReturnType<typeof buildFlujo>) => plan.rows.filter((row) => row.kind === 'estado');

describe('cumulativeProgress', () => {
  it('starts at 0, ends at exactly 1 and never goes back, in both curves', () => {
    for (const curve of ['scurve', 'linear'] as const) {
      for (const months of [1, 2, 7, 12, 36]) {
        expect(cumulativeProgress(0, months, curve)).toBe(0);
        expect(cumulativeProgress(months, months, curve)).toBe(1);
        let before = 0;
        for (let month = 1; month <= months; month += 1) {
          const now = cumulativeProgress(month, months, curve);
          expect(now).toBeGreaterThanOrEqual(before);
          before = now;
        }
      }
    }
  });

  it('is slower than linear at the start and faster in the middle', () => {
    expect(cumulativeProgress(2, 12, 'scurve')).toBeLessThan(cumulativeProgress(2, 12, 'linear'));
    expect(cumulativeProgress(6, 12, 'scurve')).toBeCloseTo(0.5);
    expect(cumulativeProgress(5, 12, 'scurve')).toBeLessThan(0.5);
  });
});

describe('buildFlujo', () => {
  it('adds the progress of the months to 100 %, with an S curve and a linear one', () => {
    for (const curve of ['scurve', 'linear'] as const) {
      const plan = buildFlujo(100_000_000, params({ curve }), 'CLP');
      const sum = estados(plan).reduce((total, row) => total + row.progress, 0);
      expect(sum).toBeCloseTo(100, 9);
      expect(estados(plan).at(-1)?.cumulativeProgress).toBe(100);
    }
  });

  it('closes the contract to the peso: the nets, the advance and the retention paid back add up to it', () => {
    for (const contract of [100_000_000, 123_456_789, 999_999_999, 7, 1]) {
      for (const curve of ['scurve', 'linear'] as const) {
        for (const months of [1, 3, 11, 12, 24]) {
          const plan = buildFlujo(contract, params({ months, curve }), 'CLP');
          const nets = estados(plan).reduce((total, row) => total + (row.gross - row.advanceReturn - row.retention), 0);
          expect(nets + plan.advance + plan.retained).toBe(contract);
          expect(plan.totals.net).toBe(contract);
          expect(plan.totals.gross).toBe(contract);
          expect(plan.totals.advanceReturn).toBe(plan.advance);
          expect(plan.totals.retention).toBe(plan.totals.retentionReturned);
          expect(plan.rows.at(-1)?.cumulative).toBe(contract);
        }
      }
    }
  });

  it('keeps every figure a whole peso, and the last month absorbs the difference', () => {
    const plan = buildFlujo(100_000_001, params({ months: 7, curve: 'scurve' }), 'CLP');
    for (const row of plan.rows) {
      for (const value of [row.gross, row.advanceReturn, row.retention, row.retentionReturned, row.net, row.cumulative]) {
        expect(Number.isInteger(value)).toBe(true);
      }
    }
    const last = estados(plan).at(-1)!;
    const before = estados(plan).slice(0, -1).reduce((total, row) => total + row.gross, 0);
    expect(last.gross).toBe(100_000_001 - before);
  });

  it('with a term of one month it bills everything at once', () => {
    const plan = buildFlujo(1_000_000, params({ months: 1 }), 'CLP');
    const [start, only, back] = plan.rows;
    expect(start).toMatchObject({ kind: 'anticipo', month: 0, net: 100_000 });
    expect(only).toMatchObject({ kind: 'estado', month: 1, progress: 100, cumulativeProgress: 100, gross: 1_000_000, advanceReturn: 100_000, retention: 50_000, net: 850_000 });
    expect(back).toMatchObject({ kind: 'devolucion', month: 2, retentionReturned: 50_000, net: 50_000, cumulative: 1_000_000 });
    expect(plan.totals.net).toBe(1_000_000);
  });

  it('with no advance there is no start row and nothing to give back', () => {
    const plan = buildFlujo(1_000_000, params({ advancePercent: 0 }), 'CLP');
    expect(plan.advance).toBe(0);
    expect(plan.rows.some((row) => row.kind === 'anticipo')).toBe(false);
    expect(plan.rows[0]).toMatchObject({ kind: 'estado', month: 1 });
    expect(plan.totals.advanceReturn).toBe(0);
    expect(plan.totals.net).toBe(1_000_000);
  });

  it('with no retention there is no row for paying it back', () => {
    const plan = buildFlujo(1_000_000, params({ retentionPercent: 0 }), 'CLP');
    expect(plan.retained).toBe(0);
    expect(plan.returnMonth).toBeNull();
    expect(plan.rows.some((row) => row.kind === 'devolucion')).toBe(false);
    expect(plan.totals.net).toBe(1_000_000);
  });

  it('stops withholding at the cap and pays back only what it withheld', () => {
    const plan = buildFlujo(120_000_000, params({ months: 12, curve: 'linear', retentionPercent: 10, retentionCapPercent: 2 }), 'CLP');
    expect(plan.retained).toBe(2_400_000);
    expect(plan.totals.retention).toBe(2_400_000);
    const withheld = estados(plan).map((row) => row.retention);
    // 10 % of 10.000.000 a month is 1.000.000: the cap is reached in the third month with 400.000.
    expect(withheld.slice(0, 4)).toEqual([1_000_000, 1_000_000, 400_000, 0]);
    expect(plan.rows.find((row) => row.kind === 'devolucion')?.retentionReturned).toBe(2_400_000);
    expect(plan.totals.net).toBe(120_000_000);
  });

  it('with a cap of zero it withholds nothing', () => {
    const plan = buildFlujo(1_000_000, params({ retentionCapPercent: 0 }), 'CLP');
    expect(plan.retained).toBe(0);
    expect(plan.totals.net).toBe(1_000_000);
  });

  it('pays the retention back after the end by default, and in the month asked', () => {
    expect(returnMonthOf({ months: 12, returnAfter: null })).toBe(13);
    expect(returnMonthOf({ months: 12, returnAfter: 3 })).toBe(15);
    const plan = buildFlujo(1_000_000, params({ months: 6, returnAfter: 3 }), 'CLP');
    expect(plan.returnMonth).toBe(9);
    expect(plan.rows.at(-1)).toMatchObject({ kind: 'devolucion', month: 9 });
  });

  it('pays it back inside the last estado when the reception is at the end of the work', () => {
    const plan = buildFlujo(1_000_000, params({ months: 4, curve: 'linear', returnAfter: 0 }), 'CLP');
    expect(plan.rows.some((row) => row.kind === 'devolucion')).toBe(false);
    const last = plan.rows.at(-1)!;
    expect(last).toMatchObject({ kind: 'estado', month: 4, retentionReturned: plan.retained });
    expect(plan.totals.net).toBe(1_000_000);
  });

  it('gives the advance back in proportion to the progress', () => {
    const plan = buildFlujo(120_000_000, params({ months: 12, curve: 'linear', advancePercent: 10 }), 'CLP');
    expect(plan.advance).toBe(12_000_000);
    for (const row of estados(plan)) expect(row.advanceReturn).toBe(1_000_000);
  });

  it('adds up in UF, to hundredths', () => {
    const plan = buildFlujo(1234.56, params({ months: 5 }), 'UF');
    expect(plan.totals.net).toBeCloseTo(1234.56, 9);
    expect(plan.totals.gross).toBeCloseTo(1234.56, 9);
    for (const row of plan.rows) expect(Math.abs(row.net * 100 - Math.round(row.net * 100))).toBeLessThan(1e-6);
  });

  it('a contract of zero gives zeros, not NaN', () => {
    const plan = buildFlujo(0, params(), 'CLP');
    expect(plan.totals.net).toBe(0);
    for (const row of plan.rows) expect(Number.isFinite(row.net)).toBe(true);
  });

  it('reads months below one as one', () => {
    expect(estados(buildFlujo(1000, params({ months: 0 }), 'CLP'))).toHaveLength(1);
  });
});

describe('labels and parsing', () => {
  it('names the rows', () => {
    expect(monthLabel({ kind: 'anticipo', month: 0 })).toBe('Inicio');
    expect(monthLabel({ kind: 'estado', month: 3 })).toBe('Mes 3');
  });

  it('parses whole numbers inside a range', () => {
    expect(parseWhole(' 12 ', 1, 120)).toEqual({ ok: true, value: 12 });
    expect(parseWhole('0', 1, 120)).toEqual({ ok: false });
    expect(parseWhole('121', 1, 120)).toEqual({ ok: false });
    expect(parseWhole('1,5', 1, 120)).toEqual({ ok: false });
    expect(parseWhole('', 1, 120)).toEqual({ ok: false });
  });
});
