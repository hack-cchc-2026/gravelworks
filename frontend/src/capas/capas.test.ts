import { describe, expect, it } from 'vitest';
import { createMockClient, MOCK_SEED } from '../api/mock';
import type { Page } from '../api/types';
import { applySimilarity } from '../vista3d/building/similarity';
import { between, compose, groupAttrs, invert, placeLayer, toLayerPoint } from './align';
import { clipToBox, cotaDe, crucePar, cruces, evaluarCruces, NO_VERIFICABLE } from './cruces';
import { groupOf, inferDiscipline } from './disciplines';
import { inferBase, resolveSheets } from './resolve';
import { EMPTY_CAPAS, readCapas } from './store';

const page = (id: string, name: string, n: number, w = 1000, h = 800): Page => ({ id, project_id: 'p', page_number: n, name, status: 'ready', width_px: w, height_px: h, dpi: 200, scale: { value: 0.12, custom_value: null, source: 'preset' }, image_url: '' });

describe('inferDiscipline', () => {
  it.each([
    ['ARQ-101 Planta primer piso', 'arquitectura'],
    ['A-101 Planta piso tipo (rev. A)', 'arquitectura'],
    ['E-201 Planta de fundaciones', 'estructura'],
    ['EST-02 Pilares', 'estructura'],
    ['ELE-101 Planta eléctrica', 'electrica'],
    ['SAN-101 Planta sanitaria', 'sanitaria'],
    ['AP-01 Red', 'agua_potable'],
    ['ALC-01 Red', 'alcantarillado'],
    ['GAS-01', 'gas'],
    ['CLI-03 Ductos', 'clima'],
    ['CD-02 Voz y datos', 'corrientes_debiles'],
    ['PAV-101 Pavimentación', 'pavimentacion'],
    ['URB-1 Urbanización', 'pavimentacion'],
    ['PV-3', 'pavimentacion'],
    ['Instalación eléctrica del primer piso', 'electrica'],
    ['Red de alcantarillado', 'alcantarillado'],
  ])('%s is %s', (name, discipline) => {
    expect(inferDiscipline(name)).toMatchObject({ discipline, sure: true });
  });

  it('falls back to architecture and says it was only a default', () => {
    expect(inferDiscipline('Hoja 7')).toEqual({ discipline: 'arquitectura', sure: false });
  });

  it('groups the specialties as the 3D filter does', () => {
    expect(groupOf('electrica')).toBe('instalaciones');
    expect(groupOf('estructura')).toBe('estructura');
    expect(groupOf('arquitectura')).toBe('arquitectura');
  });
});

describe('resolveSheets', () => {
  const pages = [page('a', 'A-101 Planta piso tipo (rev. A)', 1), page('b', 'A-101 Planta piso tipo (rev. B)', 2), page('f', 'E-201 Planta de fundaciones', 3), page('e', 'ELE-101 Planta eléctrica piso tipo (Ejemplo)', 4)];

  it('lays a layer over the architecture sheet that shares its level, the latest revision on a tie', () => {
    expect(inferBase(pages[3], [pages[0], pages[1]])).toBe('b');
    const sheets = resolveSheets(pages, EMPTY_CAPAS);
    expect(sheets.get('e')).toMatchObject({ discipline: 'electrica', suggested: true, baseId: 'b' });
    expect(sheets.get('b')?.baseId).toBeNull();
    expect(sheets.get('f')?.discipline).toBe('estructura');
  });

  it('what the person chose wins over what the name suggests', () => {
    const sheets = resolveSheets(pages, { sheets: { e: { discipline: 'clima', baseId: 'a', opacity: 0.4, visible: false } }, heights: {} });
    expect(sheets.get('e')).toMatchObject({ discipline: 'clima', suggested: false, baseId: 'a', opacity: 0.4, visible: false });
  });

  it('with several architecture sheets and nothing in common there is no base', () => {
    expect(inferBase(page('x', 'ELE Otra', 9), [pages[0], pages[1]])).toBeNull();
    expect(inferBase(page('x', 'ELE Otra', 9), [pages[0]])).toBe('a');
  });
});

describe('alignment of a layer by 2 points', () => {
  it('two points fix translation, rotation and scale', () => {
    const base = page('b', 'A', 1, 1000, 1000);
    const layer = page('l', 'L', 2, 500, 500);
    // The layer is half the size and rotated 90 degrees: (0.2, 0.2) -> (0.5, 0.5) and (0.6, 0.2) -> (0.5, 0.9) in the base.
    const placed = placeLayer(layer, base, [
      { layer: { x: 0.2, y: 0.2 }, base: { x: 0.5, y: 0.5 } },
      { layer: { x: 0.6, y: 0.2 }, base: { x: 0.5, y: 0.9 } },
    ]);
    expect(placed?.aligned).toBe(true);
    const q = applySimilarity(placed!.transform, { x: 0.6 * 500, y: 0.2 * 500 });
    expect(q.x).toBeCloseTo(500);
    expect(q.y).toBeCloseTo(900);
    const attrs = groupAttrs(placed!.transform, { offset: { x: 0, y: 0 }, width: 500, height: 500 }, { width: 1000, height: 1000 });
    expect(attrs.rotation).toBeCloseTo(90);
    expect(attrs.scale).toBeCloseTo(1);
  });

  it('without points the layer is fitted to the base box and centred; the same size lands on top', () => {
    const base = page('b', 'A', 1, 1000, 800);
    expect(placeLayer(page('l', 'L', 2, 1000, 800), base, [])).toEqual({ transform: { ax: 1, ay: 0, bx: 0, by: 0 }, aligned: false });
    const half = placeLayer(page('l', 'L', 2, 500, 800), base, [])!.transform;
    expect(half.ax).toBe(1);
    expect(half.bx).toBe(250);
  });

  it('inverts, composes and maps a click back to the layer', () => {
    const t = { ax: 0.8, ay: 0.6, bx: 30, by: -12 };
    const id = compose(t, invert(t));
    expect(id.ax).toBeCloseTo(1);
    expect(id.bx).toBeCloseTo(0);
    expect(id.by).toBeCloseTo(0);
    const shown = { width: 1000, height: 800 };
    const layerSize = { width: 400, height: 300 };
    const onLayer = { x: 0.3, y: 0.7 };
    const p = applySimilarity(t, { x: onLayer.x * layerSize.width, y: onLayer.y * layerSize.height });
    const back = toLayerPoint({ x: p.x / shown.width, y: p.y / shown.height }, t, shown, layerSize);
    expect(back.x).toBeCloseTo(0.3);
    expect(back.y).toBeCloseTo(0.7);
    // A layer shown over another layer goes through the base.
    const other = between({ ax: 1, ay: 0, bx: 10, by: 0 }, { ax: 1, ay: 0, bx: 4, by: 0 });
    expect(other.bx).toBeCloseTo(6);
  });
});

describe('saved state', () => {
  it('keeps what fits and drops the rest', () => {
    const state = readCapas(JSON.stringify({ sheets: { a: { discipline: 'gas', opacity: 7, refs: [{ layer: { x: 0.1, y: 0.2 }, base: { x: 2, y: 0 } }], x: 1 }, b: 3 }, heights: { electrica: 2.5, gas: 'alto', foo: 1 } }));
    expect(state.sheets).toEqual({ a: { discipline: 'gas', opacity: 1, refs: [] } });
    expect(state.heights).toEqual({ electrica: 2.5 });
    expect(readCapas('no json')).toEqual(EMPTY_CAPAS);
  });
});

describe('cruce de especialidades', () => {
  it('reads the cota from the name of the partida', () => {
    expect(cotaDe('NPT +0,15 m')).toBeCloseTo(0.15);
    expect(cotaDe('Rasante de acceso -0.05')).toBeCloseTo(-0.05);
    expect(cotaDe('Sin número')).toBeNull();
  });

  it('cuts a polygon to a box', () => {
    const cut = clipToBox([{ x: -1, y: -1 }, { x: 3, y: -1 }, { x: 3, y: 3 }, { x: -1, y: 3 }], { x0: 0, y0: 0, x1: 2, y1: 2 });
    expect(cut).toHaveLength(4);
  });

  it('finds the three mismatches of the example and says what cannot be verified', async () => {
    const api = createMockClient({ seed: true });
    const result = await evaluarCruces(MOCK_SEED.buildingProjectId, api);
    expect(result.pares).toHaveLength(1);
    const byRule = Object.fromEntries(result.pares[0].reglas.map((r) => [r.id, r.estado]));
    expect(byRule).toEqual({ traslape: 'descuadra', acceso: 'descuadra', estacionamientos: 'descuadra', borde: 'no_verificable', cotas: 'no_verificable' });
    expect(result.pares[0].reglas.find((r) => r.id === 'borde')?.nota).toContain(NO_VERIFICABLE);
    const found = await cruces(MOCK_SEED.buildingProjectId, api);
    expect(found.map((f) => f.origen.ref.split(':')[0]).sort()).toEqual(['acceso', 'estacionamientos', 'traslape']);
    for (const f of found) {
      expect(f).toMatchObject({ tipo: 'inconsistencia', origen: { modulo: 'capas' }, ubicacion: { hojaId: MOCK_SEED.buildingPageIds[1] } });
      expect(['alta', 'media', 'baja']).toContain(f.gravedad);
      expect(f.ubicacion.x).toBeGreaterThanOrEqual(0);
      expect(f.ubicacion.x).toBeLessThanOrEqual(1);
      expect(f.enlace).toContain(MOCK_SEED.buildingPageIds[1]);
    }
    expect(found.find((f) => f.origen.ref.startsWith('traslape'))?.gravedad).toBe('alta');
  });

  it('a rule with no data is never reported as met', () => {
    const empty = { page: page('a', 'A-101', 1), shapes: [], conditions: [] };
    const result = crucePar({ arquitectura: empty, pavimentacion: { ...empty, page: page('p', 'PAV-1', 2) }, transform: { ax: 1, ay: 0, bx: 0, by: 0 }, projectId: 'p' });
    expect(result.hallazgos).toEqual([]);
    expect(result.reglas.every((r) => r.estado === 'no_verificable' && r.nota.includes(NO_VERIFICABLE))).toBe(true);
  });
});
