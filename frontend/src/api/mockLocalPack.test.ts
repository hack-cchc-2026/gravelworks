// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { createMockClient, MOCK_SEED } from './mock';
import { fetchLocalPack, localPackImageUrl, parseLocalPack, type LocalPack } from './mockLocalPack';
import type { Condition, Page, QuantityTotal } from './types';

// Invented minimal pack: made-up ids and names, no real drawing data.
const PACK_PROJECT = '00000000-0000-4000-8000-0000000000a1';
const PACK_PAGE = '00000000-0000-4000-8000-0000000000b1';
const PACK_COND = '00000000-0000-4000-8000-0000000000c1';
const PACK_SHAPE = '00000000-0000-4000-8000-0000000000d1';

const page: Page = {
  id: PACK_PAGE,
  project_id: PACK_PROJECT,
  page_number: 1,
  name: 'Lámina de prueba',
  status: 'ready',
  width_px: 2000,
  height_px: 1000,
  dpi: 200,
  scale: { value: 0.24, custom_value: null, source: 'preset' },
  image_url: `/api/pages/${PACK_PAGE}/image`,
};
const condition: Condition = {
  id: PACK_COND,
  project_id: PACK_PROJECT,
  name: 'Partida de prueba',
  kind: 'linear',
  color: '#C0392B',
  height_in: 100,
  width_in: null,
  depth_in: null,
  diameter_in: null,
  slope_pct: 0,
  drop_run_in: null,
  quantities: [{ type: 'lineLength', uom: 'LM' }],
  notes: null,
  sort_index: 0,
};
// A value the simulation would never produce, to tell the pack's totals from simulated ones.
const quantity: QuantityTotal = {
  condition_id: PACK_COND,
  name: 'Partida de prueba',
  kind: 'linear',
  qkey: 'lineLength.LM',
  total: 123.456,
  measured_pages: 1,
  unmeasured_pages: 0,
  warnings: [],
};
const measurement = { condition_id: PACK_COND, qkey: 'lineLength.LM', value: 123.456, reason: null, warnings: [] };
const shape = {
  id: PACK_SHAPE,
  page_id: PACK_PAGE,
  condition_id: PACK_COND,
  type: 'line' as const,
  points: [
    { x: 0.1, y: 0.5 },
    { x: 0.3, y: 0.5 },
  ],
  meta: {},
  z_index: 0,
};
const pack = (): LocalPack => ({
  projects: [
    {
      project: { id: PACK_PROJECT, name: 'Proyecto de paquete (prueba)', created_at: '2027-01-01T00:00:00Z' },
      pages: [{ page, image_file: 'images/prueba 1.jpg', takeoff: { page, shapes: [shape], measurements: [measurement] } }],
      conditions: [condition],
      quantities: [quantity],
    },
  ],
});

describe('mock api with a local pack', () => {
  it('adds the pack projects, pages, conditions, shapes and totals next to the seed, with their ids', async () => {
    const api = createMockClient({ seed: true, localPack: pack() });
    const projects = await api.listProjects();
    expect(projects.map((p) => p.id)).toEqual([PACK_PROJECT, MOCK_SEED.buildingProjectId, MOCK_SEED.projectId]);

    const [loaded] = await api.listPages(PACK_PROJECT);
    expect(loaded).toMatchObject({ id: PACK_PAGE, image_url: '/__local-pack/images/prueba%201.jpg' });
    expect(api.pageImageUrl(loaded)).toBe('/__local-pack/images/prueba%201.jpg');
    await expect(api.listConditions(PACK_PROJECT)).resolves.toEqual([condition]);
    const takeoff = await api.getTakeoff(PACK_PAGE);
    expect(takeoff.shapes).toEqual([shape]);
    expect(takeoff.measurements).toEqual([measurement]);
    await expect(api.listQuantities(PACK_PROJECT)).resolves.toEqual([quantity]);
    expect(api.exportCsvUrl(PACK_PROJECT)).toContain('data:');

    // The seed is untouched, with its own synthetic images.
    await expect(api.listPages(MOCK_SEED.projectId)).resolves.toHaveLength(2);
    expect(api.pageImageUrl((await api.listPages(MOCK_SEED.projectId))[0])).toMatch(/^data:/);
  });

  it('waits for a pack that arrives later, and ignores one that fails or is null', async () => {
    let resolve!: (value: LocalPack | null) => void;
    const late = new Promise<LocalPack | null>((r) => (resolve = r));
    const api = createMockClient({ seed: true, localPack: late });
    const listing = api.listProjects();
    resolve(pack());
    expect((await listing).map((p) => p.id)).toContain(PACK_PROJECT);

    for (const localPack of [Promise.resolve(null), Promise.reject(new Error('boom')), null]) {
      const plain = await createMockClient({ seed: true, localPack }).listProjects();
      expect(plain.map((p) => p.name)).toEqual(['Edificio Las Araucarias', 'Sede vecinal Pudahuel']);
    }
  });

  it('keeps the seed ids: a pack project that reuses one is skipped', async () => {
    const clash = pack();
    clash.projects[0].project.id = MOCK_SEED.projectId;
    const api = createMockClient({ seed: true, localPack: clash });
    const projects = await api.listProjects();
    expect(projects).toHaveLength(2);
    expect(projects.find((p) => p.id === MOCK_SEED.projectId)?.name).toBe('Sede vecinal Pudahuel');
  });

  it('simulates the totals again once the project is edited', async () => {
    const api = createMockClient({ localPack: pack() });
    await api.shapesBatch(PACK_PAGE, { upserts: [], deletes: [PACK_SHAPE] });
    const [total] = await api.listQuantities(PACK_PROJECT);
    expect(total.total).toBe(0);
    expect((await api.getTakeoff(PACK_PAGE)).measurements.every((m) => m.value !== 123.456)).toBe(true);
  });
});

describe('local pack loading', () => {
  const answer = (status: number, body: unknown, ok = true) =>
    vi.fn(async () => ({ status, json: async () => (ok ? body : Promise.reject(new SyntaxError('not json'))) }) as Response);

  it('returns the pack on a 200 with a manifest', async () => {
    const fetchFn = answer(200, pack());
    const loaded = await fetchLocalPack(fetchFn);
    expect(loaded?.projects).toHaveLength(1);
    expect(fetchFn).toHaveBeenCalledWith('/__local-pack/manifest.json');
  });

  it('returns null, quietly, on 404, on the app HTML, on a network failure or on a wrong shape', async () => {
    const error = vi.spyOn(console, 'error');
    const warn = vi.spyOn(console, 'warn');
    await expect(fetchLocalPack(answer(404, null))).resolves.toBeNull();
    await expect(fetchLocalPack(answer(200, null, false))).resolves.toBeNull();
    await expect(fetchLocalPack(vi.fn(async () => Promise.reject(new TypeError('offline'))))).resolves.toBeNull();
    await expect(fetchLocalPack(answer(200, { projects: 'x' }))).resolves.toBeNull();
    await expect(fetchLocalPack(answer(200, { projects: [{ project: {} }] }))).resolves.toBeNull();
    expect(error).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
  });

  it('builds image URLs from the file name only', () => {
    expect(localPackImageUrl('images/a b.jpg')).toBe('/__local-pack/images/a%20b.jpg');
    expect(localPackImageUrl('a.jpg')).toBe('/__local-pack/images/a.jpg');
    expect(parseLocalPack(pack())?.projects).toHaveLength(1);
  });
});
