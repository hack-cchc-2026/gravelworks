import { describe, expect, it } from 'vitest';
import { CONDITIONS, TOTALS } from '../itemizado/testData';
import { itemsFromMaterialLines } from './fromMaterialLines';
import { buildOptions, itemsFromOptions } from './fromProject';

describe('buildOptions', () => {
  const options = buildOptions(CONDITIONS, TOTALS);

  it('lists each quantity of each partida with its type and unit', () => {
    expect(options.map((option) => [option.partida, option.kindLabel, option.unit, option.total])).toEqual([
      ['Muro perimetral', 'Lineal', 'm', 100],
      ['Muro perimetral', 'Lineal', 'm²', 250],
      ['Radier', 'Área', 'm²', 40.5],
      ['Cielo', 'Área', 'm²', null],
    ]);
  });

  it('keeps an unmeasured quantity as unknown, never zero', () => {
    const items = itemsFromOptions(options, options);
    expect(items[3].quantity).toBeNull();
  });
});

describe('itemsFromOptions', () => {
  const options = buildOptions(CONDITIONS, TOTALS);

  it('links the item to its quantity and names the quantity when the partida has several', () => {
    const items = itemsFromOptions(options.slice(0, 3), options);
    expect(items[0]).toMatchObject({ unit: 'm', quantity: 100, link: { conditionId: 'c-muro', qkey: 'lineLength.LM', partida: 'Muro perimetral', kind: 'Lineal' } });
    expect(items[0].description).toContain('Muro perimetral, ');
    expect(items[2]).toMatchObject({ description: 'Radier', quantity: 40.5, spec: '' });
  });

  it('keeps the naming when only one of several quantities is chosen', () => {
    expect(itemsFromOptions([options[1]], options)[0].description).toContain('Muro perimetral, ');
  });
});

describe('itemsFromMaterialLines', () => {
  it('turns material lines into items, with the grade as specification', () => {
    const items = itemsFromMaterialLines([
      { name: ' Hormigón ', grade: 'G25', unit: 'm³', quantity: 12.5 },
      { name: 'Malla', unit: 'm²', quantity: null },
      { name: '  ', unit: 'un', quantity: 3 },
    ]);
    expect(items).toHaveLength(2);
    expect(items[0]).toMatchObject({ description: 'Hormigón', spec: 'G25', quantity: 12.5, link: null });
    expect(items[1]).toMatchObject({ spec: '', quantity: null });
  });
});
