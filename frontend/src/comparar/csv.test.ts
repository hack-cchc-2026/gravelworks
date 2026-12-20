// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { CSV_BOM } from '../itemizado/csv';
import { buildChangesCsv, changesFileName } from './csv';
import type { DiffRow } from './diff';
import { summarizeDiff } from './diff';

const row = (over: Partial<DiffRow>): DiffRow => ({
  key: 'c|q',
  conditionId: 'c',
  name: 'Pilar 30×30',
  color: '#000000',
  kind: 'count',
  qkey: 'count.EA',
  quantityName: 'Cantidad',
  uom: 'EA',
  before: 10,
  after: 8,
  diff: -2,
  percent: -20,
  status: 'changed',
  price: 1500.5,
  effect: -3001,
  ...over,
});

describe('buildChangesCsv', () => {
  const rows = [row({}), row({ name: 'Tabique', uom: 'LM', before: 52.3, after: 57.1, diff: 4.8, percent: 9.18, price: undefined, effect: null })];
  const text = buildChangesCsv({ rows, summary: summarizeDiff(rows), currency: 'CLP', beforeName: 'A-101 (rev. A)', afterName: 'A-101 (rev. B)' });
  const lines = text.split('\r\n');

  it('starts with the BOM and separates with a semicolon', () => {
    expect(text.startsWith(CSV_BOM)).toBe(true);
    expect(lines[0]).toBe(`${CSV_BOM}Antes;A-101 (rev. A)`);
    expect(lines[1]).toBe('Después;A-101 (rev. B)');
    expect(lines[3]).toBe('Partida;Medida;Unidad;Antes;Después;Diferencia;Variación (%);Precio unitario ($);Efecto en costo ($);Estado');
  });

  it('keeps a negative difference as a number, with the decimal comma and no plus on a rise', () => {
    expect(lines[4]).toBe('Pilar 30×30;Cantidad;un;10;8;-2;-20,0;1500,5;-3001;Cambió');
    expect(lines[5]).toBe('Tabique;Cantidad;m;52,30;57,10;4,80;9,2;;;Cambió');
  });

  it('ends with the effect on the direct cost', () => {
    expect(lines[6]).toBe('Efecto en costo directo;;;;;;;;-3001;');
  });

  it('names the file after the project', () => {
    expect(changesFileName('Edificio Las Araucarias')).toBe('edificio-las-araucarias-cambios.csv');
    expect(changesFileName(undefined)).toBe('proyecto-cambios.csv');
  });
});
