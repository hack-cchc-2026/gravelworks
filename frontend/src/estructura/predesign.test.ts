// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { estimateLines } from './estimates';
import { predesign, type StructureInputs } from './predesign';

/**
 * The case by hand: a house of 2 levels with 70 m² per level (140 m² of slab) and 40 m of wall in all (20 m per
 * level), span 4 m, floor height 2,34 m, housing, seismic zone 2, soil C, 200 kPa, G25 and A630-420H.
 *
 * Loads: slab 0,14 m -> 3,5 + 1,0 + 2,0 = 6,5 kPa of service.
 * Steel factor of walls, beams and columns: zone 2 (1,10) x soil C (1,00) = 1,10.
 *
 * Slabs      V = 140 x 0,14 = 19,6 m³;  steel 19,6 x 100 = 1.960 kg;  formwork 140 + (4 x raíz(70) x 2) x 0,14 = 149,37 m²
 * Walls      V = 40 x 2,34 x 0,85 x 0,15 = 11,934 m³;  steel 11,934 x 80 x 1,1 = 1.050,19 kg;  formwork 2 x 40 x 2,34 x 0,85 = 159,12 m²
 * Columns    2 per level (30 m² left / 16), 4 in all, 0,25 x 0,25 x 2,34 -> V = 0,585 m³;  steel 0,585 x 180 x 1,1 = 115,83 kg;  formwork 4 x 0,25 x 2,34 x 4 = 9,36 m²
 * Beams      0,20 x 0,26 (stem) x (4 x 2 x 4 = 32 m) -> V = 1,664 m³;  steel 1,664 x 130 x 1,1 = 237,95 kg;  formwork (0,20 + 2 x 0,26) x 32 = 23,04 m²
 * Footings   strip 0,40 x 0,30 x 20 m = 2,4 m³ + 2 pads of 1,10 x 1,10 x 0,45 = 1,089 m³ -> V = 3,489 m³;  steel 3,489 x 70 = 244,23 kg;
 *            formwork 2 x 0,30 x 20 + 4 x 1,10 x 0,45 x 2 = 12 + 3,96 = 15,96 m²
 */
const HOUSE: StructureInputs = {
  levels: 2,
  floorHeight: 2.34,
  slabArea: 140,
  wallLength: 40,
  span: 4,
  use: 'vivienda',
  zone: 2,
  soil: 'C',
  soilStress: 200,
  grade: 'G25',
  columns: null,
};

const element = (result: ReturnType<typeof predesign>, name: string) => {
  const found = result.elements.find((item) => item.element === name);
  if (!found) throw new Error(name);
  return found;
};

describe('predesign of a house of 2 levels of 70 m²', () => {
  const result = predesign(HOUSE);

  it('loads and slab', () => {
    expect(result.slabThickness).toBe(0.14);
    expect(result.loads.service).toBeCloseTo(6.5, 10);
    const slab = element(result, 'losas');
    expect(slab.concrete).toBeCloseTo(19.6, 6);
    expect(slab.steel).toBeCloseTo(1960, 4);
    expect(slab.formwork).toBeCloseTo(140 + 4 * Math.sqrt(70) * 2 * 0.14, 6);
    expect(slab.formwork).toBeCloseTo(149.37, 2);
  });

  it('walls', () => {
    const walls = element(result, 'muros');
    expect(walls.concrete).toBeCloseTo(11.934, 6);
    expect(walls.steel).toBeCloseTo(1050.19, 1);
    expect(walls.formwork).toBeCloseTo(159.12, 2);
  });

  it('columns by tributary area', () => {
    expect(result.columnsPerLevel).toBe(2);
    const columns = element(result, 'pilares');
    expect(columns.concrete).toBeCloseTo(0.585, 6);
    expect(columns.steel).toBeCloseTo(115.83, 1);
    expect(columns.formwork).toBeCloseTo(9.36, 6);
  });

  it('beams', () => {
    const beams = element(result, 'vigas');
    expect(beams.concrete).toBeCloseTo(1.664, 6);
    expect(beams.steel).toBeCloseTo(237.95, 1);
    expect(beams.formwork).toBeCloseTo(23.04, 6);
  });

  it('footings', () => {
    const footings = element(result, 'fundaciones');
    expect(footings.concrete).toBeCloseTo(3.489, 6);
    expect(footings.steel).toBeCloseTo(244.23, 1);
    expect(footings.formwork).toBeCloseTo(15.96, 6);
  });

  it('the total is the sum of the elements', () => {
    expect(result.total.concrete).toBeCloseTo(19.6 + 11.934 + 0.585 + 1.664 + 3.489, 6);
    expect(result.total.steel).toBeCloseTo(1960 + 1050.19 + 115.83 + 237.95 + 244.23, 0);
    expect(result.total.formwork).toBeCloseTo(149.37 + 159.12 + 9.36 + 23.04 + 15.96, 1);
  });

  it('office adds live load, soil D and zone 3 add steel, a changed assumption flows through', () => {
    const office = predesign({ ...HOUSE, use: 'oficina' });
    expect(office.loads.service).toBeCloseTo(7, 10);
    const stiff = predesign({ ...HOUSE, zone: 3, soil: 'D' });
    expect(element(stiff, 'muros').steel).toBeCloseTo(11.934 * 80 * 1.2 * 1.05, 4);
    const thicker = predesign(HOUSE, { wallMinThickness: 0.2 });
    expect(element(thicker, 'muros').concrete).toBeCloseTo(15.912, 6);
  });

  it('a column count written by the person replaces the calculated one', () => {
    const forced = predesign({ ...HOUSE, columns: 0 });
    expect(forced.columnsPerLevel).toBe(0);
    expect(element(forced, 'pilares').concrete).toBe(0);
    expect(element(forced, 'vigas').concrete).toBe(0);
  });

  it('without measures there is nothing to build, and nothing is NaN', () => {
    const none = predesign({ ...HOUSE, slabArea: 0, wallLength: 0 });
    expect(none.total).toEqual({ concrete: 0, steel: 0, formwork: 0 });
    const broken = predesign({ ...HOUSE, levels: Number.NaN, span: Number.NaN, floorHeight: -1 });
    expect(Number.isFinite(broken.total.concrete)).toBe(true);
  });
});

describe('estimate lines for Materiales', () => {
  it('one line per element and material, with its grade, and none for what is zero', () => {
    const lines = estimateLines(predesign({ ...HOUSE, wallLength: 0, columns: 0 }), 'G25');
    // Walls, columns, beams and footings have no concrete: only the slab remains, with its 3 materials.
    expect(lines).toHaveLength(3);
    const slabConcrete = lines.find((line) => line.id === 'losas|Hormigón');
    expect(slabConcrete).toMatchObject({ element: 'losas', grade: 'G25', unit: 'm³', quantity: 19.6 });
    expect(lines.find((line) => line.id === 'losas|Acero de refuerzo')).toMatchObject({ grade: 'A630-420H', unit: 'kg', quantity: 1960 });
    expect(lines.find((line) => line.id === 'losas|Moldaje')).toMatchObject({ unit: 'm²' });
  });
});
