// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { ItemRow } from '../itemizado/rows';
import { buildCsv, materialesFileName } from './csv';
import { buildMateriales } from './rows';
import type { MaterialItem } from './store';

const row = (conditionId: string, name: string, qkey: string, quantityName: string, uom: string, value: number | null, pending: string | null = null): ItemRow => ({
  key: `${conditionId}|${qkey}`,
  conditionId,
  name,
  color: '#123456',
  kind: 'area',
  qkey,
  quantityName,
  uom,
  value,
  sheets: [],
  pending,
});

const ROWS = [
  row('losa', 'Losa', 'volume.M3', 'Volumen', 'M3', 57.004),
  row('muro', 'Muro', 'volume.M3', 'Volumen', 'M3', 10),
  row('cielo', 'Cielo', 'areaNoBackouts.SM', 'Área', 'SM', null, 'Falta fijar la escala en A-102'),
];

const item = (id: string, conditionId: string, qkey: string, name: string, spec: Partial<MaterialItem>, unit: MaterialItem['unit'], rate: number | null): MaterialItem => ({
  id,
  conditionId,
  qkey,
  name,
  kind: 'estructural',
  grade: '',
  brand: '',
  model: '',
  color: '',
  ...spec,
  unit,
  rate,
});

const ITEMS = [
  item('1', 'losa', 'volume.M3', 'Hormigón', { grade: 'G25' }, 'm³', 1),
  item('2', 'muro', 'volume.M3', 'Hormigón', { grade: 'G25' }, 'm³', 1),
  item('3', 'losa', 'volume.M3', 'Acero', { grade: '' }, 'kg', 80.5),
  item('4', 'cielo', 'areaNoBackouts.SM', 'Yeso; cartón', { kind: 'terminacion', brand: 'Volcán', model: 'ST 10', color: 'Blanco' }, 'm²', 1.05),
  item('5', 'cielo', 'areaNoBackouts.SM', '=SUM(A1)', {}, 'kg', null),
];

const lines = (text: string) => text.replace(/^\uFEFF/, '').split('\r\n');

describe('buildCsv', () => {
  const csv = buildCsv(buildMateriales({ rows: ROWS, items: ITEMS, losses: { 'hormigon|estructural|g25|m³': 5 }, elements: {} }));

  it('starts with the BOM and ends each line with CRLF', () => {
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv.endsWith('\r\n')).toBe(true);
  });

  it('writes the list first: specification, waste, quantity per element, no prices and no partial sums', () => {
    const [head, acero, hormigon, yeso] = lines(csv);
    expect(head).toBe('Material;Especificación;Unidad;Cantidad;Pérdida (%);Total;Fundaciones;Muros;Losas;Vigas;Pilares;Otros;Partidas;Estado');
    expect(head).not.toMatch(/precio|\$/i);
    // 57,00 m³ shown × 80,5 = 4588,5.
    expect(acero).toBe('Acero;Falta especificar;kg;4588,50;0;4588,50;;;4588,50;;;;Losa;');
    expect(hormigon).toBe('Hormigón;G25;m³;67;5;70,35;;10;57;;;;Losa, Muro;');
    expect(yeso).toBe('"Yeso; cartón";Volcán · ST 10 · Blanco;m²;;0;;;;;;;;Cielo;Pendiente: Cielo: Falta fijar la escala en A-102');
  });

  it('then what each condition declares, with its element, kind and state', () => {
    const all = lines(csv);
    const start = all.indexOf('');
    expect(all[start + 1]).toBe('Partida;Elemento;Base;Cantidad base;Unidad base;Material;Tipo;Especificación;Rendimiento;Unidad;Cantidad;Estado');
    expect(all.slice(start + 2, -1)).toEqual([
      'Losa;Losas;Volumen;57,00;m³;Hormigón;Estructural;G25;1;m³;57;',
      'Losa;Losas;Volumen;57,00;m³;Acero;Estructural;Falta especificar;80,5;kg;4588,50;',
      'Muro;Muros;Volumen;10;m³;Hormigón;Estructural;G25;1;m³;10;',
      'Cielo;Otros;Área;;m²;"Yeso; cartón";Terminación;Volcán · ST 10 · Blanco;1,05;m²;;Pendiente: Falta fijar la escala en A-102',
      "Cielo;Otros;Área;;m²;'=SUM(A1);Estructural;Falta especificar;;kg;;Falta el rendimiento",
    ]);
  });
});

describe('materialesFileName', () => {
  it('names the file after the project', () => {
    expect(materialesFileName('Edificio Las Araucarias')).toBe('edificio-las-araucarias-materiales.csv');
    expect(materialesFileName(undefined)).toBe('proyecto-materiales.csv');
  });
});
