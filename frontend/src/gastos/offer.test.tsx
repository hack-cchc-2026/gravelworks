import { screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { paths } from '../app/paths';
import { getPriceStore, setPriceStore } from '../itemizado/prices';
import { buildRows } from '../itemizado/rows';
import { CONDITIONS, PAGES, PROJECT_ID, RADIER, TAKEOFFS, TOTALS, fixtureClient } from '../itemizado/testData';
import { presupuestarProgress } from '../resumen/progress';
import { presupuestoSource } from '../resumen/sources/presupuesto';
import { renderApp } from '../test/utils';
import type { GastoRow, GastosState } from './model';

// Direct cost 405.000 (Radier 40,5 m² at 10.000). Gastos generales of the detail: 138.100, which is 34,1 % of it.
// Utilidades 10 % of 543.100 = 54.310; neto 597.410. With the flat 15 %: GG 60.750, utilidades 46.575, neto 512.325.
const row = (patch: Partial<GastoRow> & Pick<GastoRow, 'id'>): GastoRow => ({ group: 'personal', name: patch.id, quantity: 1, unit: 'mes', months: 1, price: null, example: false, ...patch });
const ROWS = [row({ id: 'a', months: 2, price: 50_000 }), row({ id: 'b', group: 'faenas', unit: 'gl', months: 0, price: 30_000 }), row({ id: 'c', group: 'garantias', unit: '%', months: 0, price: 2 })];
const saveGastos = (state: GastosState) => localStorage.setItem(`gw:gastos:${PROJECT_ID}`, JSON.stringify(state));

beforeEach(() => {
  localStorage.clear();
  setPriceStore(null);
  getPriceStore().set(PROJECT_ID, 'c-radier', 'areaNoBackouts.SM', 10000);
});
afterEach(() => localStorage.clear());

describe('the detail of gastos generales reaches every total of the offer', () => {
  it('Flujo de caja takes the neto of the offer with the detail', async () => {
    saveGastos({ rows: ROWS, useDetail: true });
    renderApp(paths.flujo(PROJECT_ID), { client: fixtureClient() });
    expect(await screen.findByText(/Sale de Presupuesto: \$597\.410/)).toBeInTheDocument();
  });

  it('Flujo de caja keeps the flat percentage while the switch is off', async () => {
    saveGastos({ rows: ROWS, useDetail: false });
    renderApp(paths.flujo(PROJECT_ID), { client: fixtureClient() });
    expect(await screen.findByText(/Sale de Presupuesto: \$512\.325/)).toBeInTheDocument();
  });

  it('the summary of the project works out the same offer', () => {
    const rows = buildRows({ conditions: CONDITIONS, totals: TOTALS, pages: PAGES, takeoffs: new Map(Object.entries(TAKEOFFS)) });
    const settings = { gg: 15, utilidades: 10, imprevistos: 0, areaKey: null };
    const prices = { [RADIER]: 10_000 };
    // 597.410 neto + 19 % of IVA (113.508,9 → 113.509) = 710.919.
    expect(presupuestarProgress(rows, prices, 'CLP', { apuRows: 0, settings, gastos: { rows: ROWS, useDetail: true } })?.offer?.total).toBe(710_919);
    expect(presupuestarProgress(rows, prices, 'CLP', { apuRows: 0, settings, gastos: { rows: ROWS, useDetail: false } })?.offer?.total).toBe(609_667);
    expect(presupuestarProgress(rows, prices, 'CLP', { apuRows: 0, settings })?.offer?.total).toBe(609_667);
  });

  it('the source of the summary reads the detail, and only when it was saved', () => {
    expect(presupuestoSource.read(PROJECT_ID)).toBeNull();
    saveGastos({ rows: ROWS, useDetail: true });
    expect(presupuestoSource.read(PROJECT_ID)).toMatchObject({ apuRows: 0, gastos: { useDetail: true } });
    expect(presupuestoSource.read(PROJECT_ID)?.gastos?.rows).toHaveLength(3);
  });
});
