// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { buildRows, pendingNotice, pendingText, subtotalOf, summarize } from './rows';
import { CIELO, CONDITIONS, MURO_LM, MURO_SM, PAGES, RADIER, TAKEOFFS, TOTALS } from './testData';

const takeoffs = new Map(Object.entries(TAKEOFFS));
const rows = () => buildRows({ conditions: CONDITIONS, totals: TOTALS, pages: PAGES, takeoffs });
const byKey = (key: string) => {
  const row = rows().find((r) => r.key === key);
  if (!row) throw new Error(`no row ${key}`);
  return row;
};

describe('buildRows', () => {
  it('makes one row per quantity of each condition, in condition order', () => {
    expect(rows().map((r) => r.key)).toEqual([MURO_LM, MURO_SM, RADIER, CIELO]);
  });

  it('carries the backend quantity and the sheets where it was measured', () => {
    const muro = byKey(MURO_LM);
    expect(muro.value).toBe(100);
    expect(muro.sheets).toEqual([{ id: 'pg-101', name: 'A-101' }]);
    expect(muro.pending).toBeNull();
    expect(muro.uom).toBe('LM');
  });

  it('marks a row pending with the reason and the sheet when a sheet has no scale', () => {
    const cielo = byKey(CIELO);
    expect(cielo.value).toBeNull();
    expect(cielo.sheets).toEqual([]);
    expect(cielo.pending).toBe('Falta fijar la escala en A-102');
  });

  it('ignores a sheet where the condition has no shapes, even without scale', () => {
    // A-102 has no scale and no shapes of Muro: it must not make Muro pending.
    expect(byKey(MURO_LM).pending).toBeNull();
  });

  it('is pending as "Sin medir" when the backend did not measure it and no sheet says why', () => {
    const noTakeoffs = buildRows({ conditions: CONDITIONS, totals: TOTALS, pages: PAGES, takeoffs: new Map() });
    expect(noTakeoffs.find((r) => r.key === CIELO)?.pending).toBe('Sin medir');
  });

  it('joins several sheets and several reasons', () => {
    const takeoff = (id: string, reason: string) => ({
      page: PAGES[0],
      shapes: [{ ...TAKEOFFS['pg-102'].shapes[0], page_id: id }],
      measurements: [{ ...TAKEOFFS['pg-102'].measurements[3], reason }],
    });
    const pages = [
      { ...PAGES[0], id: 'a', name: 'A-1' },
      { ...PAGES[0], id: 'b', name: 'A-2' },
      { ...PAGES[0], id: 'c', name: 'A-3' },
    ];
    const result = buildRows({
      conditions: [CONDITIONS[2]],
      totals: [TOTALS[3]],
      pages,
      takeoffs: new Map([
        ['a', takeoff('a', 'missing_scale')],
        ['b', takeoff('b', 'missing_scale')],
        ['c', takeoff('c', 'missing_dimension')],
      ]),
    });
    expect(result[0].pending).toBe('Falta fijar la escala en A-1, A-2. Falta una dimensión en A-3');
  });
});

describe('subtotal and direct cost', () => {
  it('multiplies the quantity as shown, so the subtotal checks out by hand', () => {
    const row = { ...byKey(MURO_LM), value: 167.6403, uom: 'LM' };
    expect(subtotalOf(row, { [MURO_LM]: 15_000 })).toBe(2_514_600);
  });

  const prices = { [MURO_LM]: 1500, [MURO_SM]: 20000, [CIELO]: 9999 };

  it('multiplies quantity by unit price', () => {
    expect(subtotalOf(byKey(MURO_LM), prices)).toBe(150_000);
    expect(subtotalOf(byKey(MURO_SM), prices)).toBe(5_000_000);
  });

  it('has no subtotal without a price', () => {
    expect(subtotalOf(byKey(RADIER), prices)).toBeNull();
  });

  it('has no subtotal for a pending row even if it has a price', () => {
    expect(subtotalOf(byKey(CIELO), prices)).toBeNull();
  });

  it('sums only the rows with a price and no pending reason', () => {
    expect(summarize(rows(), prices)).toEqual({ directCost: 5_150_000, pendingRows: 1, unpricedRows: 1 });
  });

  it('is zero with no prices at all', () => {
    expect(summarize(rows(), {}).directCost).toBe(0);
  });

  it('counts a zero price as a price', () => {
    expect(subtotalOf(byKey(MURO_LM), { [MURO_LM]: 0 })).toBe(0);
    expect(summarize(rows(), { [MURO_LM]: 0 }).unpricedRows).toBe(2);
  });

  it('words the notice for one and for many', () => {
    expect(pendingNotice(1)).toBe('El costo directo no incluye 1 fila pendiente.');
    expect(pendingNotice(3)).toBe('El costo directo no incluye 3 filas pendientes.');
  });
});

describe('pendingText', () => {
  it('says the reason in Spanish with the sheets', () => {
    expect(pendingText(new Map([['missing_scale', ['A-102', 'A-103']]]))).toBe('Falta fijar la escala en A-102, A-103');
  });

  it('joins several reasons with a period', () => {
    expect(
      pendingText(
        new Map([
          ['missing_scale', ['A-102']],
          ['missing_dimension', ['A-101']],
        ]),
      ),
    ).toBe('Falta fijar la escala en A-102. Falta una dimensión en A-101');
  });

  it('without sheets it is the reason alone, and an empty reason is "Sin medir"', () => {
    expect(pendingText(new Map([['missing_dimension', []]]))).toBe('Falta una dimensión');
    expect(pendingText(new Map([['', []]]))).toBe('Sin medir');
    expect(pendingText(new Map([['', ['A-101']]]))).toBe('Sin medir en A-101');
  });

  it('is empty when there is no reason', () => {
    expect(pendingText(new Map())).toBe('');
  });
});
