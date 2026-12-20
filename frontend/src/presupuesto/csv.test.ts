// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { buildRows } from '../itemizado/rows';
import { CONDITIONS, MURO_LM, PAGES, RADIER, TAKEOFFS, TOTALS } from '../itemizado/testData';
import type { Apu } from './apu';
import { apuFileName, buildApuCsv, buildPresupuestoCsv, presupuestoFileName } from './csv';
import { DEFAULT_PERCENTAGES } from './summary';

const rows = buildRows({ conditions: CONDITIONS, totals: TOTALS, pages: PAGES, takeoffs: new Map(Object.entries(TAKEOFFS)) });
const split = (text: string) => text.replace(/^\uFEFF/, '').split('\r\n').filter(Boolean).map((line) => line.split(';'));

// Radier 40,5 m² at 10.000 = 405.000; Muro 100 m at 2.500 = 250.000. Direct cost 655.000.
const prices = { [RADIER]: 10_000, [MURO_LM]: 2_500 };

describe('buildPresupuestoCsv', () => {
  const text = buildPresupuestoCsv({ rows, prices, currency: 'CLP', percentages: DEFAULT_PERCENTAGES });
  const lines = split(text);

  it('uses the BOM and the semicolon so Excel in Spanish reads it', () => {
    expect(text.startsWith('\uFEFF')).toBe(true);
    expect(text.endsWith('\r\n')).toBe(true);
    expect(lines[0]).toEqual(['Ítem', 'Partida', 'Unidad', 'Cantidad', 'Precio unitario ($)', 'Subtotal ($)', 'Incidencia (%)']);
  });

  it('has one line per row with its price, subtotal and incidence', () => {
    expect(lines[1]).toEqual(['1', 'Muro perimetral · Largo', 'm', '100', '2500', '250000', '38,2']);
    expect(lines[3]).toEqual(['3', 'Radier', 'm²', '40,50', '10000', '405000', '61,8']);
  });

  it('leaves a pending row without price, subtotal or incidence', () => {
    expect(lines[4]).toEqual(['4', 'Cielo', 'm²', '', '', '', '']);
  });

  it('ends with the summary of the offer', () => {
    // 655.000 + GG 98.250 = 753.250; utilidades 75.325; neto 828.575; IVA 157.429 (157.428,25); total 986.004.
    expect(lines.slice(5, 12)).toEqual([
      ['', 'Costo directo', '', '', '', '655000', ''],
      ['', 'Gastos generales (15 %)', '', '', '', '98250', ''],
      ['', 'Utilidades (10 %)', '', '', '', '75325', ''],
      ['', 'Imprevistos (0 %)', '', '', '', '0', ''],
      ['', 'Neto', '', '', '', '828575', ''],
      ['', 'IVA (19 %)', '', '', '', '157429', ''],
      ['', 'Total parcial', '', '', '', '986004', ''],
    ]);
    expect(lines[12]).toEqual(['Faltan 2 filas por incluir. Un precio que falta no se cuenta como cero.']);
    expect(lines[13]).toEqual(['El costo directo no incluye 1 fila pendiente.']);
  });

  it('writes UF with two decimals', () => {
    const uf = split(buildPresupuestoCsv({ rows, prices: { [RADIER]: 2.5 }, currency: 'UF', percentages: DEFAULT_PERCENTAGES }));
    expect(uf[0][4]).toBe('Precio unitario (UF)');
    expect(uf[3].slice(4)).toEqual(['2,5', '101,25', '100,0']);
  });

  it('does not let a name run as a formula', () => {
    const odd = rows.map((row) => ({ ...row, name: '=SUM(A1)' }));
    expect(buildPresupuestoCsv({ rows: odd, prices, currency: 'CLP', percentages: DEFAULT_PERCENTAGES })).toContain("'=SUM(A1)");
  });
});

describe('buildApuCsv', () => {
  const apus: Record<string, Apu> = {
    [RADIER]: {
      lines: [
        { id: '1', type: 'material', description: 'Hormigón; H20', unit: 'm³', yield: 0.1, price: 90_000 },
        { id: '2', type: 'labor', description: 'Cuadrilla', unit: 'HH', yield: 0.2, price: 5_000 },
      ],
    },
  };
  const lines = split(buildApuCsv({ rows, apus, currency: 'CLP' }));

  it('lists the lines of each APU and its total, and skips rows without APU', () => {
    expect(lines[0]).toEqual(['Ítem', 'Partida', 'Unidad de la partida', 'Tipo', 'Descripción', 'Unidad', 'Rendimiento', 'Precio unitario ($)', 'Subtotal ($)']);
    expect(lines).toHaveLength(4);
    expect(lines[2]).toEqual(['3', 'Radier', 'm²', 'Mano de obra', 'Cuadrilla', 'HH', '0,2', '5000', '1000']);
    expect(lines[3]).toEqual(['3', 'Radier', 'm²', 'Total APU', '', '', '', '', '10000']);
  });

  it('quotes a description that holds the separator', () => {
    expect(buildApuCsv({ rows, apus, currency: 'CLP' })).toContain('"Hormigón; H20"');
  });
});

describe('file names', () => {
  it('come from the project name', () => {
    expect(presupuestoFileName('Edificio Las Araucarias')).toBe('edificio-las-araucarias-presupuesto.csv');
    expect(apuFileName(undefined)).toBe('proyecto-apu.csv');
  });
});
