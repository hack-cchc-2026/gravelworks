import { describe, expect, it } from 'vitest';
import type { ItemRow } from '../itemizado/rows';
import { buildCsv, materialesFileName } from './csv';
import { buildMateriales, materialKey } from './rows';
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
  row('cielo', 'Cielo', 'areaNoBackouts.SM', 'Área', 'SM', null, 'Falta fijar la escala en A-102'),
];

const item = (id: string, conditionId: string, qkey: string, name: string, grade: string, unit: MaterialItem['unit'], rate: number | null): MaterialItem => ({
  id,
  conditionId,
  qkey,
  name,
  grade,
  unit,
  rate,
});

const ITEMS = [
  item('1', 'losa', 'volume.M3', 'Hormigón', 'G25', 'm³', 1),
  item('2', 'losa', 'volume.M3', 'Acero', 'A630-420H', 'kg', 80.5),
  item('3', 'cielo', 'areaNoBackouts.SM', 'Yeso; cartón', '', 'm²', 1.05),
  item('4', 'cielo', 'areaNoBackouts.SM', '=SUM(A1)', '', 'kg', null),
];

const lines = (text: string) => text.replace(/^\uFEFF/, '').split('\r\n');

describe('buildCsv', () => {
  const materiales = buildMateriales({ rows: ROWS, items: ITEMS, losses: { [materialKey('Hormigón', 'G25', 'm³')]: 5 } });
  const csv = buildCsv(materiales);

  it('starts with the BOM and ends each line with CRLF', () => {
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv.endsWith('\r\n')).toBe(true);
  });

  it('writes the totals first, with waste, decimal comma and no partial sums', () => {
    const [head, acero, hormigon, yeso] = lines(csv);
    expect(head).toBe('Material;Grado;Unidad;Cantidad;Pérdida (%);Total;Partidas;Estado');
    // 57,00 m³ shown × 80,5 = 4588,5.
    expect(acero).toBe('Acero;A630-420H;kg;4588,50;0;4588,50;Losa;');
    expect(hormigon).toBe('Hormigón;G25;m³;57;5;59,85;Losa;');
    expect(yeso).toBe('"Yeso; cartón";;m²;;0;;Cielo;Pendiente: Cielo: Falta fijar la escala en A-102');
  });

  it('then what each condition declares, with its state', () => {
    const all = lines(csv);
    const start = all.indexOf('');
    expect(all[start + 1]).toBe('Partida;Base;Cantidad base;Unidad base;Material;Grado;Rendimiento;Unidad;Cantidad;Estado');
    expect(all.slice(start + 2, -1)).toEqual([
      'Losa;Volumen;57,00;m³;Hormigón;G25;1;m³;57;',
      'Losa;Volumen;57,00;m³;Acero;A630-420H;80,5;kg;4588,50;',
      'Cielo;Área;;m²;"Yeso; cartón";;1,05;m²;;Pendiente: Falta fijar la escala en A-102',
      "Cielo;Área;;m²;'=SUM(A1);;;kg;;Falta el rendimiento",
    ]);
  });
});

describe('materialesFileName', () => {
  it('names the file after the project', () => {
    expect(materialesFileName('Edificio Los Aromos')).toBe('edificio-los-aromos-materiales.csv');
    expect(materialesFileName(undefined)).toBe('proyecto-materiales.csv');
  });
});
