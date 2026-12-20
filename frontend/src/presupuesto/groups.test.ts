// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { ItemRow } from '../itemizado/rows';
import { flattenGroups, groupRows, groupSubtotal, subtotalLabel } from './groups';

const row = (conditionId: string, name: string, over: Partial<ItemRow> = {}): ItemRow => ({
  key: `${conditionId}|q`,
  conditionId,
  name,
  color: '#000000',
  kind: 'area',
  qkey: 'q',
  quantityName: 'Superficie',
  uom: 'SM',
  value: 10,
  sheets: [],
  pending: null,
  ...over,
});

const ROWS = [row('c-cielo', 'Cielo'), row('c-muro', 'Muro perimetral'), row('c-radier', 'Radier'), row('c-muro2', 'Muro interior')];

describe('groupRows', () => {
  it('groups by the element of the name, in the order of the elements, keeping the order inside each', () => {
    const groups = groupRows(ROWS, {});
    expect(groups.map((group) => [group.label, group.rows.map((r) => r.name)])).toEqual([
      ['Fundaciones', ['Radier']],
      ['Muros', ['Muro perimetral', 'Muro interior']],
      ['Otros', ['Cielo']],
    ]);
    expect(flattenGroups(groups).map((r) => r.name)).toEqual(['Radier', 'Muro perimetral', 'Muro interior', 'Cielo']);
  });

  it('follows the element the person chose in Materiales', () => {
    const groups = groupRows(ROWS, { 'c-cielo': 'losas' });
    expect(groups.map((group) => group.label)).toEqual(['Fundaciones', 'Muros', 'Losas']);
  });
});

describe('groupSubtotal', () => {
  const prices = { 'c-muro|q': 1000, 'c-radier|q': 500 };

  it('adds the priced rows and is complete when none is left out', () => {
    const [fundaciones] = groupRows(ROWS, {});
    expect(groupSubtotal(fundaciones, prices, 'CLP')).toEqual({ amount: 5000, missing: 0 });
    expect(subtotalLabel(0)).toBe('Subtotal');
  });

  it('is partial when a row has no price or is pending, and a missing price is not zero', () => {
    const muros = groupRows(ROWS, {})[1];
    expect(groupSubtotal(muros, prices, 'CLP')).toEqual({ amount: 10000, missing: 1 });
    const pending = groupRows([row('c-cielo', 'Cielo', { pending: 'Falta fijar la escala en A-102' })], { 'c-cielo': 'losas' })[0];
    expect(groupSubtotal(pending, { 'c-cielo|q': 700 }, 'CLP')).toEqual({ amount: 0, missing: 1 });
    expect(subtotalLabel(1)).toBe('Subtotal parcial');
  });
});
