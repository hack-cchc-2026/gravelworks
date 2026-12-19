import { describe, expect, it } from 'vitest';
import { apuTotal } from '../presupuesto/apu';
import { SAMPLE_BASE, type BaseProject } from './base';
import {
  adjustByUf,
  apuFromEstimate,
  checkRange,
  DEFAULT_UF_TODAY,
  differencePercent,
  estimateUnitPrice,
  fromPesos,
  INSUFFICIENT_LABEL,
  nameSimilarity,
  normalizeName,
  originText,
  planUse,
  projectConsiderations,
  similarProjects,
  weightedMedian,
  type Target,
} from './similar';

const target: Target = { type: 'edificio-habitacional', areaM2: 8000, floors: 8, region: 'Metropolitana' };
const ids = () => {
  let n = 0;
  return () => `id-${(n += 1)}`;
};

/** A work with one partida, to control the numbers. */
function work(code: string, over: Partial<BaseProject>, price: number, name = 'Muro de hormigón armado'): BaseProject {
  return {
    code,
    id: `t-${code}`,
    name: `Obra ${code}`,
    type: 'edificio-habitacional',
    region: 'Metropolitana',
    areaM2: 8000,
    floors: 8,
    closeYear: 2026,
    uf: 40000,
    months: 20,
    ggPercent: 15,
    utilidadesPercent: 10,
    netoUf: 200000,
    partidas: [{ name, uom: 'M3', lines: [{ type: 'material', description: 'Hormigón', unit: 'm³', yield: 1, price }] }],
    ...over,
  };
}

describe('the example base', () => {
  it('has 6 to 8 works, all with a year from 2022 to 2026 and the partidas of the itemizado', () => {
    expect(SAMPLE_BASE.length).toBeGreaterThanOrEqual(6);
    expect(SAMPLE_BASE.length).toBeLessThanOrEqual(8);
    for (const project of SAMPLE_BASE) {
      expect(project.closeYear).toBeGreaterThanOrEqual(2022);
      expect(project.closeYear).toBeLessThanOrEqual(2026);
      expect(project.partidas.length).toBeGreaterThan(4);
    }
    const names = SAMPLE_BASE.flatMap((project) => project.partidas.map((partida) => partida.name.toLowerCase())).join('|');
    for (const word of ['muro', 'tabique', 'losa', 'radier', 'puerta', 'ventana', 'pilar', 'viga']) expect(names).toContain(word);
  });

  it('only has invented works: generic names and no real data', () => {
    expect(SAMPLE_BASE.map((project) => project.id).every((id) => id.startsWith('ejemplo-'))).toBe(true);
  });
});

describe('similarProjects', () => {
  it('scores from 0 to 100 and puts the same type, size and region first', () => {
    const list = similarProjects(target, SAMPLE_BASE);
    expect(list).toHaveLength(SAMPLE_BASE.length);
    for (const item of list) {
      expect(item.score).toBeGreaterThanOrEqual(0);
      expect(item.score).toBeLessThanOrEqual(100);
    }
    expect(list[0].project.type).toBe('edificio-habitacional');
    expect(list[0].project.region).toBe('Metropolitana');
    for (let i = 1; i < list.length; i += 1) expect(list[i - 1].score).toBeGreaterThanOrEqual(list[i].score);
  });

  it('gives 100 to an identical, current work and explains each factor in a line', () => {
    const same = work('X', { areaM2: 8000, floors: 8 }, 1000);
    const [item] = similarProjects(target, [same]);
    expect(item.score).toBe(100);
    expect(item.factors.map((factor) => factor.key)).toEqual(['tipo', 'area', 'pisos', 'region', 'antiguedad']);
    expect(item.factors.reduce((sum, factor) => sum + factor.max, 0)).toBe(100);
    expect(item.factors[0].text).toMatch(/mismo tipo/);
    expect(item.factors.every((factor) => factor.text.length > 0)).toBe(true);
  });

  it('lowers the score for another type, another size, another region and an older work', () => {
    const base = similarProjects(target, [work('A', {}, 1)])[0].score;
    expect(similarProjects(target, [work('B', { type: 'colegio' }, 1)])[0].score).toBe(base - 30);
    expect(similarProjects(target, [work('C', { type: 'vivienda-social' }, 1)])[0].score).toBe(base - 15);
    expect(similarProjects(target, [work('D', { areaM2: 2000 }, 1)])[0].score).toBe(base - 25);
    expect(similarProjects(target, [work('E', { region: 'Biobío' }, 1)])[0].score).toBe(base - 15);
    expect(similarProjects(target, [work('F', { region: 'Valparaíso' }, 1)])[0].score).toBe(base - 7);
    expect(similarProjects(target, [work('G', { closeYear: 2023 }, 1)])[0].score).toBe(base - 7);
    expect(similarProjects(target, [work('H', { floors: 4 }, 1)])[0].score).toBe(base - 7);
  });

  it('leaves out a factor the project does not define and shares its points among the others', () => {
    const [item] = similarProjects({ type: 'edificio-habitacional', areaM2: null, floors: null, region: null }, [work('A', {}, 1)]);
    expect(item.score).toBe(100);
    const missing = item.factors.filter((factor) => factor.max === 0);
    expect(missing.map((factor) => factor.key)).toEqual(['area', 'pisos', 'region']);
    expect(missing[0].text).toMatch(/no cuenta/);
    expect(item.factors.reduce((sum, factor) => sum + factor.max, 0)).toBe(100);
  });

  it('uses the current year given, not the clock', () => {
    const old = work('A', { closeYear: 2022 }, 1);
    const now2026 = similarProjects(target, [old], { currentYear: 2026 })[0].score;
    const now2022 = similarProjects(target, [old], { currentYear: 2022 })[0].score;
    expect(now2022).toBeGreaterThan(now2026);
  });
});

describe('normalizeName and nameSimilarity', () => {
  it('drops tildes, capitals, dimensions, small words and plurals', () => {
    expect(normalizeName('Muro de hormigón e=20 cm')).toEqual(['muro', 'hormigon']);
    expect(normalizeName('PILAR 30×30')).toEqual(['pilar']);
    expect(normalizeName('Artefactos sanitarios')).toEqual(['artefacto', 'sanitario']);
    expect(normalizeName('Tabiques de yeso-cartón e=10 cm')).toEqual(['tabique', 'yeso', 'carton']);
    expect(normalizeName('Pilares')).toEqual(['pilar']);
    expect(normalizeName('Radier e=10 cm')).toEqual(['radier']);
  });

  it('matches the same thing written differently', () => {
    expect(nameSimilarity('Muro de hormigón e=20 cm', 'Muro exterior de hormigón armado')).toBeGreaterThan(0.3);
    expect(nameSimilarity('MURO DE HORMIGON', 'muro de hormigón armado')).toBeGreaterThan(0.5);
    expect(nameSimilarity('Puertas', 'Puerta con marco')).toBeGreaterThan(0.3);
    expect(nameSimilarity('Artefactos sanitarios', 'Artefacto sanitario')).toBe(1);
  });

  it('does not match other things or other materials', () => {
    expect(nameSimilarity('Artefactos sanitarios', 'Puerta con marco')).toBe(0);
    expect(nameSimilarity('Muro de albañilería', 'Muro de hormigón armado')).toBe(0);
    expect(nameSimilarity('', 'Muro')).toBe(0);
  });
});

describe('weightedMedian', () => {
  it('is the value that leaves half of the weight at each side', () => {
    expect(weightedMedian([{ value: 100, weight: 1 }, { value: 200, weight: 1 }, { value: 900, weight: 1 }])).toBe(200);
    // A heavy low value pulls the median down: an unweighted median would be 200.
    expect(weightedMedian([{ value: 100, weight: 10 }, { value: 200, weight: 1 }, { value: 900, weight: 1 }])).toBe(100);
    expect(weightedMedian([{ value: 100, weight: 1 }, { value: 300, weight: 1 }])).toBe(200);
    expect(weightedMedian([])).toBeNull();
    expect(weightedMedian([{ value: 5, weight: 0 }])).toBeNull();
  });
});

describe('estimateUnitPrice', () => {
  it('brings each price to pesos of today with the UF of its day and the UF of today', () => {
    // 40.000 pesos on a day with UF 40.000 are 1 UF: with a UF of 50.000 today they are 50.000 pesos.
    expect(adjustByUf(40000, 40000, 50000)).toBe(50000);
    const base = [work('A', { uf: 40000 }, 40000), work('B', { uf: 20000 }, 20000)];
    const result = estimateUnitPrice({ name: 'Muro de hormigón e=20 cm', uom: 'M3' }, target, base, { ufToday: 50000 });
    expect(result.status).toBe('ok');
    if (result.status !== 'ok') return;
    expect(result.sources.map((source) => source.priceThen).sort()).toEqual([20000, 40000]);
    expect(result.sources.map((source) => source.priceToday)).toEqual([50000, 50000]);
    expect(result.median).toBe(50000);
    expect(result.ufToday).toBe(50000);
  });

  it('gives the weighted median, the range and how many works contribute', () => {
    const far = { type: 'colegio', region: 'Biobío', closeYear: 2023 } as const;
    const base = [work('A', {}, 100000), work('B', far, 200000), work('C', far, 900000)];
    const result = estimateUnitPrice({ name: 'Muro', uom: 'M3' }, target, base, { ufToday: 40000 });
    expect(result.status).toBe('ok');
    if (result.status !== 'ok') return;
    expect(result.n).toBe(3);
    expect(result.min).toBe(100000);
    expect(result.max).toBe(900000);
    // A is the most similar and weighs more than the other two together: the median is its price, not the middle one.
    expect(result.median).toBe(100000);
    expect(result.closest.source.project.code).toBe('A');
  });

  it('readjusts the lines of the most similar work and the total adds them up', () => {
    const base = [work('A', { uf: 20000 }, 10000), work('B', { uf: 20000, areaM2: 7000 }, 12000)];
    const result = estimateUnitPrice({ name: 'Muro', uom: 'M3' }, target, base, { ufToday: 40000 });
    if (result.status !== 'ok') throw new Error('expected an estimate');
    expect(result.closest.lines[0].price).toBe(20000);
    expect(result.closest.total).toBe(20000);
    expect(result.closest.lines[0].price).not.toBe(base[0].partidas[0].lines[0].price);
  });

  it('returns «Sin comparables suficientes» with fewer than 2 works, and never invents', () => {
    const one = estimateUnitPrice({ name: 'Muro', uom: 'M3' }, target, [work('A', {}, 100000)]);
    expect(one).toEqual({ status: 'insufficient', label: INSUFFICIENT_LABEL, found: 1 });
    expect(estimateUnitPrice({ name: 'Muro', uom: 'M3' }, target, [])).toMatchObject({ status: 'insufficient', found: 0 });
    // Same unit and name but too different to be comparable (another type, size, region and age).
    const far = [work('A', { type: 'colegio', areaM2: 500, region: 'Magallanes', closeYear: 2022, floors: 1 }, 1), work('B', { type: 'colegio', areaM2: 500, region: 'Magallanes', closeYear: 2022, floors: 1 }, 1)];
    expect(estimateUnitPrice({ name: 'Muro', uom: 'M3' }, target, far)).toMatchObject({ status: 'insufficient', found: 0 });
    // Nothing in the base is a window in square metres.
    expect(estimateUnitPrice({ name: 'Ventana', uom: 'SM' }, target, SAMPLE_BASE)).toMatchObject({ status: 'insufficient' });
  });

  it('asks for the same unit', () => {
    const base = [work('A', {}, 1), work('B', {}, 2)];
    expect(estimateUnitPrice({ name: 'Muro perimetral', uom: 'SM' }, target, base).status).toBe('insufficient');
    expect(estimateUnitPrice({ name: 'Muro de hormigón', uom: 'm3' }, target, base).status).toBe('ok');
  });

  it('finds the partidas of the sample project in the example base', () => {
    const rows: [string, string][] = [
      ['Muro de hormigón e=20 cm', 'M3'],
      ['Pilar 30×30', 'M3'],
      ['Losa e=15 cm', 'M3'],
      ['Radier e=10 cm', 'M3'],
      ['Tabique e=10 cm', 'SM'],
      ['Puertas', 'EA'],
      ['Artefactos sanitarios', 'EA'],
    ];
    for (const [name, uom] of rows) {
      const result = estimateUnitPrice({ name, uom }, target, SAMPLE_BASE);
      expect(result.status, name).toBe('ok');
      if (result.status !== 'ok') continue;
      expect(result.n).toBeGreaterThanOrEqual(2);
      expect(result.min).toBeLessThanOrEqual(result.median);
      expect(result.median).toBeLessThanOrEqual(result.max);
    }
    // Puertas do not take the price of the sanitary fixtures, nor a wall in square metres the one of a wall in m³.
    const puertas = estimateUnitPrice({ name: 'Puertas', uom: 'EA' }, target, SAMPLE_BASE);
    if (puertas.status !== 'ok') throw new Error('expected an estimate');
    expect(puertas.sources.every((source) => /puerta/i.test(source.partida.name))).toBe(true);
    expect(estimateUnitPrice({ name: 'Muro perimetral', uom: 'SM' }, target, SAMPLE_BASE).status).toBe('insufficient');
  });
});

describe('differencePercent and checkRange', () => {
  it('compares a price with the estimate', () => {
    expect(differencePercent(110, 100)).toBeCloseTo(10);
    expect(differencePercent(80, 100)).toBeCloseTo(-20);
    expect(differencePercent(80, 0)).toBeNull();
    expect(checkRange(50, { min: 60, max: 90 })).toBe('below');
    expect(checkRange(60, { min: 60, max: 90 })).toBe('inside');
    expect(checkRange(91, { min: 60, max: 90 })).toBe('above');
  });
});

describe('projectConsiderations', () => {
  it('gives gastos generales, utilidades, plazo and cost per m² with their range and sources', () => {
    const base = [work('A', { ggPercent: 14, utilidadesPercent: 9, months: 20, netoUf: 200000 }, 1), work('B', { ggPercent: 16, utilidadesPercent: 11, months: 24, netoUf: 240000 }, 1)];
    const result = projectConsiderations(target, base, { ufToday: 40000 });
    expect(result.comparables).toBe(2);
    expect(result.gg).toMatchObject({ min: 14, max: 16, n: 2 });
    expect(result.gg?.sources.map((source) => source.project.code)).toEqual(['A', 'B']);
    expect(result.utilidades).toMatchObject({ min: 9, max: 11 });
    expect(result.plazoMeses).toMatchObject({ min: 20, max: 24 });
    // 200.000 UF over 8.000 m² is 25 UF/m²: 1.000.000 pesos at UF 40.000.
    expect(result.costoPorM2?.min).toBeCloseTo(1_000_000);
    expect(result.costoPorM2?.max).toBeCloseTo(1_200_000);
  });

  it('scales the plazo with the square root of the size and needs the m²', () => {
    const base = [work('A', { months: 20 }, 1), work('B', { months: 20 }, 1)];
    const bigger = projectConsiderations({ ...target, areaM2: 32000 }, base);
    expect(bigger.plazoMeses?.value).toBeCloseTo(40);
    expect(projectConsiderations({ ...target, areaM2: null }, base).plazoMeses).toBeNull();
  });

  it('gives nothing with fewer than 2 comparable works', () => {
    const result = projectConsiderations(target, [work('A', {}, 1)]);
    expect(result).toMatchObject({ comparables: 1, gg: null, utilidades: null, plazoMeses: null, costoPorM2: null });
  });

  it('has typical values in the example base', () => {
    const result = projectConsiderations(target, SAMPLE_BASE);
    expect(result.gg?.value).toBeGreaterThan(10);
    expect(result.gg?.value).toBeLessThan(20);
    expect(result.costoPorM2?.value).toBeGreaterThan(500_000);
  });
});

describe('apuFromEstimate', () => {
  const base = [work('A', { uf: 40800 }, 100000), work('B', { uf: 40800, areaM2: 7000 }, 110000)];
  const result = estimateUnitPrice({ name: 'Muro', uom: 'M3' }, target, base, { ufToday: DEFAULT_UF_TODAY });
  if (result.status !== 'ok') throw new Error('expected an estimate');

  it('writes the origin with the number of works and new ids', () => {
    const apu = apuFromEstimate(result, 'CLP', ids());
    expect(apu.origin).toBe('Comparado con 2 obras similares (datos de ejemplo)');
    expect(originText(5)).toBe('Comparado con 5 obras similares (datos de ejemplo)');
    expect(apu.lines.map((line) => line.id)).toEqual(['id-1']);
    expect(apuTotal(apu, 'CLP')).toBe(result.closest.total);
  });

  it('converts to UF when the project is in UF, so the price is not absurd', () => {
    const apu = apuFromEstimate(result, 'UF', ids());
    expect(apuTotal(apu, 'UF')).toBeCloseTo(result.closest.total / DEFAULT_UF_TODAY, 1);
    expect(apuTotal(apu, 'UF')).toBeLessThan(10);
    expect(fromPesos(40800, 'UF', 40800)).toBe(1);
    expect(fromPesos(1234.4, 'CLP', 40800)).toBe(1234);
  });
});

describe('planUse', () => {
  it('writes the price when it was the APU, or there was none', () => {
    for (const source of ['apu', 'none', 'unapplied'] as const) expect(planUse(source, null)).toEqual({ asksAboutPrice: false, writePrice: true });
  });

  it('asks about a price typed by hand and keeps it unless told to replace it', () => {
    for (const source of ['manual', 'diverged'] as const) {
      expect(planUse(source, null)).toEqual({ asksAboutPrice: true, writePrice: false });
      expect(planUse(source, 'keep')).toEqual({ asksAboutPrice: true, writePrice: false });
      expect(planUse(source, 'replace')).toEqual({ asksAboutPrice: true, writePrice: true });
    }
  });
});
