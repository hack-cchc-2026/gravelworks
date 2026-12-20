// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { ItemRow } from '../itemizado/rows';
import { buildMaterialLines, buildPartidaUses, MISSING_SPEC, specificationOf, tidy, type MaterialLinesInput } from './materialLines';
import type { MaterialItem } from './store';

const row = (conditionId: string, name: string, qkey: string, uom: string, value: number | null, pending: string | null = null): ItemRow => ({
  key: `${conditionId}|${qkey}`,
  conditionId,
  name,
  color: '#123456',
  kind: 'linear',
  qkey,
  quantityName: qkey,
  uom,
  value,
  sheets: [],
  pending,
});

/** Muro (muros), Losa (losas), Pilar (pilares), Radier (fundaciones), Viga (vigas), Cielo not measured (otros). */
const ROWS: ItemRow[] = [
  row('muro', 'Muro de hormigón e=20 cm', 'surfaceAreaSingleSide.SM', 'SM', 778.56),
  row('muro', 'Muro de hormigón e=20 cm', 'volume.M3', 'M3', 155.7064),
  row('losa', 'Losa e=15 cm', 'areaBackouts.SM', 'SM', 756.64),
  row('losa', 'Losa e=15 cm', 'volume.M3', 'M3', 117.61),
  row('pilar', 'Pilar 30×30', 'volume.M3', 'M3', 4.54),
  row('radier', 'Radier e=10 cm', 'volume.M3', 'M3', 43.5),
  row('viga', 'Viga V1 20×50', 'volume.M3', 'M3', 12),
  row('cielo', 'Cielo', 'areaNoBackouts.SM', 'SM', null, 'Falta fijar la escala en A-102'),
];

let next = 0;
function item(conditionId: string, qkey: string, name: string, spec: Partial<Pick<MaterialItem, 'kind' | 'grade' | 'brand' | 'model' | 'color'>>, unit: MaterialItem['unit'], rate: number | null): MaterialItem {
  next += 1;
  return { id: `i${next}`, conditionId, qkey, name, kind: 'estructural', grade: '', brand: '', model: '', color: '', ...spec, unit, rate };
}
const concrete = (conditionId: string, grade: string) => item(conditionId, 'volume.M3', 'Hormigón', { grade }, 'm³', 1);

const input = (items: MaterialItem[], extra: Partial<MaterialLinesInput> = {}): MaterialLinesInput => ({ rows: ROWS, items, losses: {}, elements: {}, ...extra });

describe('specificationOf', () => {
  it('is the grade of a structural material', () => {
    expect(specificationOf({ kind: 'estructural', grade: ' G25 ', brand: 'x', model: 'y', color: 'z' })).toBe('G25');
  });

  it('is brand, model and colour of a finish', () => {
    expect(specificationOf({ kind: 'terminacion', grade: '', brand: 'Cordillera', model: 'Atenas  45×45', color: 'Gris' })).toBe('Cordillera · Atenas 45×45 · Gris');
  });

  it('is null when an attribute it needs is empty, never a guess', () => {
    expect(specificationOf({ kind: 'estructural', grade: '  ', brand: 'Cordillera', model: '', color: '' })).toBeNull();
    expect(specificationOf({ kind: 'terminacion', grade: 'G25', brand: 'Cordillera', model: 'Atenas', color: '' })).toBeNull();
  });

  it('tidies spaces', () => {
    expect(tidy('  Acero   A630 ')).toBe('Acero A630');
  });
});

describe('buildMaterialLines', () => {
  it('adds concrete up by grade and breaks it down by element, never one global number', () => {
    const lines = buildMaterialLines(input([concrete('muro', 'G25'), concrete('losa', 'g25'), concrete('radier', 'G20'), concrete('pilar', 'G30'), concrete('viga', 'G30')]));
    expect(lines.map((line) => [line.material, line.specification, line.unit])).toEqual([
      ['Hormigón', 'G20', 'm³'],
      ['Hormigón', 'G25', 'm³'],
      ['Hormigón', 'G30', 'm³'],
    ]);
    const [g20, g25, g30] = lines;
    expect(g20?.byElement).toEqual([{ element: 'fundaciones', quantity: 43.5 }]);
    // 155,7064 m³ is shown 155,71: the line adds what is shown, so it checks out by hand.
    expect(g25?.byElement).toEqual([
      { element: 'muros', quantity: 155.71 },
      { element: 'losas', quantity: 117.61 },
    ]);
    expect(g25?.quantity).toBeCloseTo(273.32, 9);
    expect(g30?.byElement).toEqual([
      { element: 'vigas', quantity: 12 },
      { element: 'pilares', quantity: 4.54 },
    ]);
    expect(g30?.partidas).toEqual(['Pilar 30×30', 'Viga V1 20×50']);
  });

  it('never mixes units on one line', () => {
    const lines = buildMaterialLines(
      input([concrete('losa', 'G25'), item('losa', 'areaBackouts.SM', 'Hormigón', { grade: 'G25' }, 'm²', 0.15), item('muro', 'volume.M3', 'Acero', { grade: 'A630' }, 'kg', 80)]),
    );
    expect(lines.map((line) => `${line.material} ${line.specification} ${line.unit}`)).toEqual(['Acero A630 kg', 'Hormigón G25 m²', 'Hormigón G25 m³']);
    expect(lines.find((line) => line.unit === 'm²')?.quantity).toBeCloseTo(113.496, 9);
    expect(lines.find((line) => line.material === 'Acero')?.quantity).toBeCloseTo(12456.8, 9);
  });

  it('says «Falta especificar» without a grade and keeps each such material on its own line', () => {
    const lines = buildMaterialLines(input([concrete('muro', ''), concrete('losa', '  '), concrete('pilar', 'G30')]));
    expect(lines.map((line) => [line.specification, line.specified, line.quantity])).toEqual([
      ['G30', true, 4.54],
      [MISSING_SPEC, false, 155.71],
      [MISSING_SPEC, false, 117.61],
    ]);
  });

  it('groups finishes by brand, model and colour, and asks for the one that is missing', () => {
    const ceramic = (conditionId: string, color: string) =>
      item(conditionId, 'areaBackouts.SM', 'Cerámica', { kind: 'terminacion', brand: 'Cordillera', model: 'Atenas 45×45', color }, 'm²', 1);
    const lines = buildMaterialLines(input([ceramic('losa', 'Gris'), ceramic('losa', 'Beige'), ceramic('losa', '')]));
    expect(lines.map((line) => line.specification)).toEqual(['Cordillera · Atenas 45×45 · Beige', 'Cordillera · Atenas 45×45 · Gris', MISSING_SPEC]);
  });

  it('applies the waste of a line to its total only, not to its breakdown', () => {
    const lines = buildMaterialLines(input([concrete('muro', 'G25'), concrete('losa', 'G25')], { losses: { 'hormigon|estructural|g25|m³': 5 } }));
    expect(lines[0]?.key).toBe('hormigon|estructural|g25|m³');
    expect(lines[0]?.loss).toBe(5);
    expect(lines[0]?.total).toBeCloseTo(273.32 * 1.05, 9);
    expect(lines[0]?.byElement.map((part) => part.quantity)).toEqual([155.71, 117.61]);
  });

  it('shows no quantity, only the reason, when a base is not measured; the measured elements keep theirs', () => {
    const plaster = (conditionId: string, qkey: string) => item(conditionId, qkey, 'Yeso', { grade: 'ST' }, 'm²', 1);
    const [line] = buildMaterialLines(input([plaster('losa', 'areaBackouts.SM'), plaster('cielo', 'areaNoBackouts.SM')], { losses: { 'yeso|estructural|st|m²': 10 } }));
    expect(line).toMatchObject({ quantity: null, total: null, pending: 'Cielo: Falta fijar la escala en A-102' });
    expect(line?.byElement).toEqual([
      { element: 'losas', quantity: 756.64 },
      { element: 'otros', quantity: null },
    ]);
  });

  it('marks an element as not measured when any of its bases is not, even if another one in it is', () => {
    const rows = [row('a', 'Muro A', 'volume.M3', 'M3', 10), row('b', 'Muro B', 'volume.M3', 'M3', null, 'Falta una dimensión')];
    const [line] = buildMaterialLines({ rows, items: [concrete('a', 'G25'), concrete('b', 'G25')], losses: {}, elements: {} });
    expect(line?.byElement).toEqual([{ element: 'muros', quantity: null }]);
    expect(line?.pending).toBe('Muro B: Falta una dimensión');
  });

  it('follows the element the person chose over the one the name says', () => {
    const [line] = buildMaterialLines(input([concrete('radier', 'G20')], { elements: { radier: 'losas' } }));
    expect(line?.byElement).toEqual([{ element: 'losas', quantity: 43.5 }]);
  });

  it('leaves out incomplete materials and materials of conditions that no longer exist', () => {
    const lines = buildMaterialLines(
      input([
        item('losa', 'volume.M3', ' ', { grade: 'G25' }, 'm³', 1),
        item('losa', 'volume.M3', 'Hormigón', { grade: 'G25' }, 'm³', null),
        item('losa', 'gone.M3', 'Hormigón', { grade: 'G25' }, 'm³', 1),
        concrete('borrada', 'G25'),
      ]),
    );
    expect(lines).toEqual([]);
  });

  it('carries no price', () => {
    const [line] = buildMaterialLines(input([concrete('losa', 'G25')]));
    expect(Object.keys(line ?? {}).sort()).toEqual(['byElement', 'key', 'loss', 'material', 'partidas', 'pending', 'quantity', 'specification', 'specified', 'total', 'unit']);
  });
});

describe('buildPartidaUses', () => {
  it('lists every condition with its element, bases and what each material asks for', () => {
    const steel = item('muro', 'volume.M3', 'Acero', { grade: 'A630' }, 'kg', 80);
    const partidas = buildPartidaUses({ rows: ROWS, items: [steel, concrete('cielo', 'G25')], elements: {} });
    expect(partidas.map((p) => [p.name, p.element])).toEqual([
      ['Muro de hormigón e=20 cm', 'muros'],
      ['Losa e=15 cm', 'losas'],
      ['Pilar 30×30', 'pilares'],
      ['Radier e=10 cm', 'fundaciones'],
      ['Viga V1 20×50', 'vigas'],
      ['Cielo', 'otros'],
    ]);
    expect(partidas[0]?.uses[0]).toMatchObject({ missing: null, pending: null });
    expect(partidas[0]?.uses[0]?.quantity).toBeCloseTo(12456.8, 9);
    // Cielo has no volume: that material has no base.
    expect(partidas[5]?.uses[0]).toMatchObject({ missing: 'base', quantity: null });
  });

  it('a material with everything written on an unmeasured base is pending, not incomplete', () => {
    const partidas = buildPartidaUses({ rows: ROWS, items: [item('cielo', 'areaNoBackouts.SM', 'Yeso', {}, 'm²', 1)], elements: {} });
    expect(partidas[5]?.uses[0]).toMatchObject({ missing: null, quantity: null, pending: 'Falta fijar la escala en A-102' });
  });
});

describe('estimated lines', () => {
  const estimate = (id: string, element: 'losas' | 'muros', quantity: number) => ({ id, source: 'estructura', element, material: 'Hormigón', grade: 'G25', unit: 'm³' as const, quantity });

  it('makes lines of their own after the measured ones, never added to a measured line of the same material', () => {
    const lines = buildMaterialLines(input([concrete('muro', 'G25')], { estimates: [estimate('a', 'losas', 10), estimate('b', 'muros', 5)] }));
    expect(lines).toHaveLength(2);
    expect(lines[0].estimated).toBeUndefined();
    expect(lines[1]).toMatchObject({ estimated: true, material: 'Hormigón', specification: 'G25', unit: 'm³', quantity: 15, total: 15 });
    expect(lines[1].key).not.toBe(lines[0].key);
    expect(lines[1].byElement).toEqual([{ element: 'muros', quantity: 5 }, { element: 'losas', quantity: 10 }]);
  });

  it('takes the waste of its own key', () => {
    const [line] = buildMaterialLines(input([], { estimates: [estimate('a', 'losas', 10)], losses: { 'estimado|hormigon|g25|m³': 10 } }));
    expect(line.total).toBeCloseTo(11, 10);
  });
});
