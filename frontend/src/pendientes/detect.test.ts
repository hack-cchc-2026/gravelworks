import { describe, expect, it } from 'vitest';
import type { TakeoffResponse } from '../api/types';
import { CONDITIONS, PAGES, TAKEOFFS, TOTALS } from '../itemizado/testData';
import { detectPendientes, joinList, missingDimensions, sheetForMandante } from './detect';
import { PENDING_CONDITIONS, PENDING_PAGES, PENDING_TAKEOFFS, PENDING_TOTALS } from './testData';

const takeoffs = (record: Record<string, TakeoffResponse>) => new Map(Object.entries(record));
const detect = () =>
  detectPendientes({ pages: PENDING_PAGES, conditions: PENDING_CONDITIONS, totals: PENDING_TOTALS, takeoffs: takeoffs(PENDING_TAKEOFFS) });
const byId = (id: string) => {
  const found = detect().find((pending) => pending.id === id);
  if (!found) throw new Error(`no pending ${id}`);
  return found;
};

describe('detectPendientes', () => {
  it('finds a ready sheet without scale and proposes the question', () => {
    const sheet = byId('escala:pg-102');
    expect(sheet.kind).toBe('sin-escala');
    expect(sheet.title).toBe('Hoja A-102');
    expect(sheet.reason).toBe('Falta fijar la escala');
    expect(sheet.question).toBe('¿Pueden confirmar la escala de la lámina A-102, con el tamaño de papel en que se imprime, o indicar una cota de referencia?');
    // It does not say the sheet has no scale: it is only not set in the app yet (INI-108).
    expect(sheet.question).not.toContain('no indica');
    expect(sheet.targets).toEqual([{ pageId: 'pg-102', pageName: 'A-102', conditionId: null }]);
  });

  it('finds a sheet with a process error, which cannot be opened', () => {
    const sheet = byId('error:pg-103');
    expect(sheet.kind).toBe('error');
    expect(sheet.question).toContain('No pudimos abrir la lámina A-103.');
    expect(sheet.targets).toEqual([{ pageId: null, pageName: 'A-103', conditionId: null }]);
  });

  it('does not ask for the scale of a sheet with nothing drawn, such as a page of the memoria', () => {
    const memoria = { ...PAGES[1], id: 'pg-m', name: 'Memoria-page-2', status: 'ready' as const, scale: null };
    const empty: TakeoffResponse = { ...PENDING_TAKEOFFS['pg-102'], shapes: [], measurements: [] };
    expect(detectPendientes({ pages: [memoria], conditions: [], totals: [], takeoffs: new Map() })).toEqual([]);
    expect(detectPendientes({ pages: [memoria], conditions: [], totals: [], takeoffs: takeoffs({ 'pg-m': empty }) })).toEqual([]);
  });

  it('does not list a sheet that is still processing', () => {
    const pending = { ...PAGES[1], id: 'pg-9', name: 'A-9', status: 'pending' as const, scale: null };
    const found = detectPendientes({ pages: [pending], conditions: [], totals: [], takeoffs: new Map() });
    expect(found).toEqual([]);
  });

  it('names the missing height of a linear partida with the readable reason', () => {
    const muro = byId('cantidad:c-muro:missing_dimension');
    expect(muro.kind).toBe('no-medida');
    expect(muro.reason).toBe('Falta el alto');
    expect(muro.detail).toBe('Superficie (una cara) en A-101');
    expect(muro.question).toBe('Para medir «Muro perimetral» en la lámina A-101 falta el alto. ¿Pueden indicar el alto?');
    expect(muro.targets).toEqual([{ pageId: 'pg-101', pageName: 'A-101', conditionId: 'c-muro' }]);
  });

  it('names the missing thickness of an area partida', () => {
    const losa = byId('cantidad:c-losa:missing_dimension');
    expect(losa.reason).toBe('Falta el espesor');
    expect(losa.question).toContain('falta el espesor');
  });

  it('falls back to the generic reason when the dimension is set but the backend could not measure', () => {
    const conditions = PENDING_CONDITIONS.map((c) => (c.id === 'c-muro' ? { ...c, height_in: 96 } : c));
    const found = detectPendientes({ pages: PENDING_PAGES, conditions, totals: PENDING_TOTALS, takeoffs: takeoffs(PENDING_TAKEOFFS) });
    const muro = found.find((pending) => pending.id === 'cantidad:c-muro:missing_dimension');
    expect(muro?.reason).toBe('Falta una dimensión');
    expect(muro?.question).toContain('¿Pueden indicar las dimensiones que faltan?');
  });

  it('does not repeat a sheet without scale as a null quantity of each partida on it', () => {
    expect(detect().filter((pending) => pending.id.startsWith('cantidad:c-muro:missing_scale'))).toEqual([]);
  });

  it('asks about a quantity with another reason with its readable text', () => {
    const invalid = {
      ...PENDING_TAKEOFFS['pg-101'],
      measurements: [{ condition_id: 'c-muro', qkey: 'lineLength.LM', value: null, reason: 'invalid_geometry', warnings: [] }],
    };
    const found = detectPendientes({
      pages: PENDING_PAGES,
      conditions: PENDING_CONDITIONS,
      totals: PENDING_TOTALS,
      takeoffs: takeoffs({ 'pg-101': invalid }),
    });
    const geometry = found.find((pending) => pending.id === 'cantidad:c-muro:invalid_geometry');
    expect(geometry?.reason).toBe('Forma no válida');
    expect(geometry?.detail).toBe('Largo en A-101');
  });

  it('finds a partida with no measurement at all and links it to the first ready sheet', () => {
    const pilar = byId('sin-medir:c-pilar');
    expect(pilar.kind).toBe('sin-medicion');
    expect(pilar.reason).toBe('Sin ninguna medición');
    expect(pilar.question).toContain('La partida «Pilar» no tiene ninguna medición.');
    expect(pilar.targets).toEqual([{ pageId: 'pg-101', pageName: 'A-101', conditionId: 'c-pilar' }]);
  });

  it('does not list a partida that has measurements as without measurement', () => {
    expect(detect().some((pending) => pending.id === 'sin-medir:c-muro')).toBe(false);
  });

  it('ignores a sheet where the partida has no shapes, whatever its scale says', () => {
    const found = detectPendientes({ pages: PAGES, conditions: CONDITIONS, totals: TOTALS, takeoffs: takeoffs(TAKEOFFS) });
    expect(found.map((pending) => pending.id)).toEqual(['escala:pg-102']);
  });

  it('is empty when the sheet has its scale and everything is measured', () => {
    const scaled = PAGES.map((page) => ({ ...page, scale: { value: 0.12, custom_value: null, source: 'preset' as const } }));
    const measured = TOTALS.map((total) => ({ ...total, total: 1, measured_pages: 1, unmeasured_pages: 0 }));
    const ok = { 'pg-101': TAKEOFFS['pg-101'], 'pg-102': { ...TAKEOFFS['pg-102'], measurements: [] } };
    expect(detectPendientes({ pages: scaled, conditions: CONDITIONS, totals: measured, takeoffs: takeoffs(ok) })).toEqual([]);
  });

  it('puts sheets first in sheet order, then partidas in partida order', () => {
    expect(detect().map((pending) => pending.id)).toEqual([
      'escala:pg-102',
      'error:pg-103',
      'cantidad:c-muro:missing_dimension',
      'cantidad:c-losa:missing_dimension',
      'sin-medir:c-pilar',
    ]);
  });

  it('gives the same ids on every run, so saved edits keep pointing at them', () => {
    expect(detect().map((pending) => pending.id)).toEqual(detect().map((pending) => pending.id));
  });
});

describe('missingDimensions', () => {
  it('lists only what the quantities need and the partida lacks', () => {
    const muro = PENDING_CONDITIONS[0];
    expect(missingDimensions(muro, ['lineLength'])).toEqual([]);
    expect(missingDimensions(muro, ['surfaceAreaSingleSide'])).toEqual(['el alto']);
    expect(missingDimensions(muro, ['volume'])).toEqual(['el espesor', 'el alto']);
    expect(missingDimensions({ ...muro, height_in: 96 }, ['surfaceAreaSingleSide'])).toEqual([]);
  });

  it('takes the width as depth on a count with no depth', () => {
    const pilar = { ...PENDING_CONDITIONS[2], width_in: 12, depth_in: null };
    expect(missingDimensions(pilar, ['countPerimeter'])).toEqual([]);
  });
});

describe('joinList', () => {
  it('joins with commas and y', () => {
    expect(joinList([])).toBe('');
    expect(joinList(['A'])).toBe('A');
    expect(joinList(['A', 'B'])).toBe('A y B');
    expect(joinList(['A', 'B', 'C'])).toBe('A, B y C');
  });
});

describe('sheetForMandante (INI-108)', () => {
  it('names a page of a PDF by its number and file, never by the internal name', () => {
    expect(sheetForMandante('2277-61-LP26_ARQ-page-3')).toBe('la página 3 de «2277-61-LP26_ARQ»');
    expect(sheetForMandante('planos-PAGE-12')).toBe('la página 12 de «planos»');
  });

  it('keeps the name a sheet already has', () => {
    expect(sheetForMandante(' A-102 ')).toBe('la lámina A-102');
    expect(sheetForMandante('ARQ-01 Plantas (rev. B)')).toBe('la lámina ARQ-01 Plantas (rev. B)');
  });
});
