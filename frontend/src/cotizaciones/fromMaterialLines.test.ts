// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { ItemRow } from '../itemizado/rows';
import { buildMaterialLines } from '../materiales/materialLines';
import type { MaterialItem } from '../materiales/store';
import { hasLine, itemsFromMaterialLines } from './fromMaterialLines';

const row = (conditionId: string, name: string, qkey: string, uom: string, value: number | null, pending: string | null = null): ItemRow => ({
  key: `${conditionId}|${qkey}`,
  conditionId,
  name,
  color: '#123456',
  kind: 'area',
  qkey,
  quantityName: qkey,
  uom,
  value,
  sheets: [],
  pending,
});

const material = (id: string, conditionId: string, qkey: string, over: Partial<MaterialItem>): MaterialItem => ({
  id,
  conditionId,
  qkey,
  name: 'Hormigón',
  kind: 'estructural',
  grade: '',
  brand: '',
  model: '',
  color: '',
  unit: 'm³',
  rate: 1,
  ...over,
});

const ROWS = [row('losa', 'Losa e=15 cm', 'volume.M3', 'M3', 100), row('cielo', 'Cielo', 'areaNoBackouts.SM', 'SM', null, 'Falta fijar la escala en A-102')];

const lines = buildMaterialLines({
  rows: ROWS,
  items: [
    material('1', 'losa', 'volume.M3', { grade: 'G25' }),
    material('2', 'losa', 'volume.M3', { name: 'Malla', unit: 'm²', rate: 2 }),
    material('3', 'cielo', 'areaNoBackouts.SM', { name: 'Yeso cartón', kind: 'terminacion', brand: 'Marca', model: 'Tipo 1', color: 'Blanco', unit: 'm²' }),
  ],
  losses: {},
  elements: {},
});

describe('itemsFromMaterialLines', () => {
  const items = itemsFromMaterialLines(lines);
  const of = (description: string) => items.find((item) => item.description === description)!;

  it('turns each line of the materials list into an item, with its specification and unit', () => {
    expect(items).toHaveLength(3);
    expect(of('Hormigón')).toMatchObject({ spec: 'G25', unit: 'm³', quantity: 100, link: null });
    expect(of('Yeso cartón').spec).toBe('Marca · Tipo 1 · Blanco');
  });

  it('keeps «Falta especificar» as an empty specification: it is never guessed', () => {
    expect(of('Malla')).toMatchObject({ spec: '', quantity: 200 });
  });

  it('keeps a quantity that is not measured as unknown, never zero', () => {
    expect(of('Yeso cartón').quantity).toBeNull();
  });

  it('uses the quantity with its waste', () => {
    const withLoss = buildMaterialLines({
      rows: ROWS,
      items: [material('1', 'losa', 'volume.M3', { grade: 'G25' })],
      losses: { [lines.find((line) => line.material === 'Hormigón')!.key]: 10 },
      elements: {},
    });
    expect(itemsFromMaterialLines(withLoss)[0].quantity).toBeCloseTo(110);
  });
});

describe('hasLine', () => {
  it('knows a line that is already an item, ignoring case', () => {
    const [item] = itemsFromMaterialLines(lines.filter((line) => line.material === 'Hormigón'));
    expect(hasLine([{ ...item, description: 'hormigón' }], lines.find((line) => line.material === 'Hormigón')!)).toBe(true);
    expect(hasLine([{ ...item, unit: 'kg' }], lines.find((line) => line.material === 'Hormigón')!)).toBe(false);
    expect(hasLine([], lines[0])).toBe(false);
  });
});
