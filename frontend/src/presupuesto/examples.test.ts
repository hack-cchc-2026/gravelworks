// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { createMockClient, MOCK_SEED } from '../api/mock';
import { buildRows } from '../itemizado/rows';
import { apuTotal } from './apu';
import { apuFromReference, buildExampleApus, REFERENCE_ORIGIN, referencesFor } from './examples';

async function buildingRows() {
  const api = createMockClient({ seed: true });
  const id = MOCK_SEED.buildingProjectId;
  const [conditions, totals, pages] = await Promise.all([api.listConditions(id), api.listQuantities(id), api.listPages(id)]);
  return buildRows({ conditions, totals, pages, takeoffs: new Map() });
}

const counter = () => {
  let n = 0;
  return () => `id-${++n}`;
};

describe('buildExampleApus', () => {
  it('gives an APU to one quantity of each partida of the sample building, never twice to the same one', async () => {
    const rows = await buildingRows();
    const found = buildExampleApus(rows, {}, counter());
    const named = Object.keys(found).map((key) => {
      const row = rows.find((candidate) => candidate.key === key);
      return `${row?.name}|${row?.qkey}`;
    });
    expect(named.sort()).toEqual(
      [
        'Artefactos sanitarios|count.EA',
        'Losa e=15 cm|volume.M3',
        'Muro de hormigón e=20 cm|volume.M3',
        'Pilar 30×30|volume.M3',
        'Puertas|count.EA',
        'Radier e=10 cm|volume.M3',
        'Tabique e=10 cm|surfaceAreaBothSides.SM',
      ].sort(),
    );
  });

  it('covers the four kinds of input between all of them, with positive totals and unique line ids', async () => {
    const found = Object.values(buildExampleApus(await buildingRows(), {}, counter()));
    const lines = found.flatMap((apu) => apu.lines);
    expect(new Set(lines.map((line) => line.type))).toEqual(new Set(['material', 'labor', 'equipment', 'subcontract']));
    expect(new Set(lines.map((line) => line.id)).size).toBe(lines.length);
    for (const apu of found) expect(apuTotal(apu, 'CLP')).toBeGreaterThan(0);
  });

  it('keeps an APU the person already made', async () => {
    const rows = await buildingRows();
    const puertas = rows.find((row) => row.name === 'Puertas');
    const mine = { lines: [{ id: 'x', type: 'labor' as const, description: 'Mía', unit: 'HH', yield: 1, price: 1 }] };
    const found = buildExampleApus(rows, { [puertas?.key ?? '']: mine }, counter());
    expect(Object.keys(found)).not.toContain(puertas?.key);
    expect(Object.keys(found)).toHaveLength(6);
  });

  it('adds nothing to a project that is not the sample building', async () => {
    expect(buildExampleApus([], {}, counter())).toEqual({});
  });

  it('writes where the sample APUs came from', async () => {
    const found = Object.values(buildExampleApus(await buildingRows(), {}, counter()));
    expect(found.every((apu) => apu.origin === REFERENCE_ORIGIN)).toBe(true);
  });
});

describe('references', () => {
  it('are offered by the unit of the row, and each one adds up to something', () => {
    expect(referencesFor('M3').map((reference) => reference.id)).toEqual(['muro', 'losa', 'pilar', 'radier']);
    expect(referencesFor('SM').map((reference) => reference.id)).toEqual(['tabique']);
    expect(referencesFor('EA').map((reference) => reference.id)).toEqual(['puerta', 'artefacto']);
    expect(referencesFor('LM')).toEqual([]);
    for (const reference of referencesFor('M3')) expect(apuTotal(apuFromReference(reference, counter()), 'CLP')).toBeGreaterThan(0);
  });

  it('start an APU with its origin and new line ids', () => {
    const apu = apuFromReference(referencesFor('SM')[0], counter());
    expect(apu.origin).toBe('Referencia: edificio habitacional, ejemplo');
    expect(apu.lines.map((line) => line.id)).toEqual(['id-1', 'id-2', 'id-3', 'id-4']);
  });
});
