import { describe, expect, it } from 'vitest';
import { createMockClient, MOCK_SEED } from './mock';
import { MOCK_PLAN } from './mockPlan';
import type { Shape } from './types';

const pdf = (size = 1000) => ({ name: 'planos.pdf', mime: 'application/pdf', size });

async function projectWithPage() {
  const api = createMockClient({ pdfPages: 1 });
  const project = await api.createProject('Obra');
  const ticket = await api.createUpload(project.id, pdf());
  await api.putFile(ticket, new Blob([new Uint8Array(1000)]));
  await api.completeUpload(ticket.source_file_id);
  await api.getUpload(ticket.source_file_id);
  const [page] = await api.listPages(project.id);
  return { api, project, page, ticket };
}

/** A horizontal line of `meters` m on a 1:100 plan. */
function lineOf(meters: number, pageId: string, conditionId: string): Shape {
  const px = (meters / 100 / 0.0254) * MOCK_PLAN.dpi;
  return {
    id: crypto.randomUUID(),
    page_id: pageId,
    condition_id: conditionId,
    type: 'line',
    points: [
      { x: 0.1, y: 0.5 },
      { x: 0.1 + px / MOCK_PLAN.width, y: 0.5 },
    ],
    meta: {},
    z_index: 0,
  };
}

describe('mock api: projects and uploads', () => {
  it('starts empty unless seeded', async () => {
    await expect(createMockClient().listProjects()).resolves.toEqual([]);
    const seeded = await createMockClient({ seed: true }).listProjects();
    expect(seeded.map((p) => p.name)).toEqual(['Edificio Las Araucarias', 'Sede vecinal Pudahuel']);
  });

  it('never leaks internal state by reference', async () => {
    const api = createMockClient({ seed: true });
    const [first] = await api.listProjects();
    first.name = 'changed';
    const [again] = await api.listProjects();
    expect(again.name).not.toBe('changed');
  });

  it('rejects files the contract does not accept', async () => {
    const api = createMockClient();
    const project = await api.createProject('Obra');
    await expect(api.createUpload(project.id, pdf(0))).rejects.toMatchObject({ status: 422, code: 'empty_file' });
    await expect(api.createUpload(project.id, pdf(201 * 1024 * 1024))).rejects.toMatchObject({ status: 413, code: 'file_too_large' });
    await expect(api.createUpload(project.id, { name: 'a.tiff', mime: 'image/tiff', size: 10 })).rejects.toMatchObject({
      status: 422,
      code: 'unsupported_file_type',
    });
  });

  it('runs the three-step upload and gets pages ready one poll at a time', async () => {
    const api = createMockClient({ pdfPages: 3 });
    const project = await api.createProject('Obra');
    const ticket = await api.createUpload(project.id, pdf());
    expect(ticket).toMatchObject({ method: 'PUT', headers: { 'Content-Type': 'application/pdf' } });

    await expect(api.completeUpload(ticket.source_file_id)).rejects.toMatchObject({
      status: 409,
      code: 'upload_incomplete',
      details: { expected_bytes: 1000, actual_bytes: 0 },
    });

    const progress: number[] = [];
    await api.putFile(ticket, new Blob([new Uint8Array(1000)]), (p) => progress.push(p.loaded));
    expect(progress.at(-1)).toBe(1000);

    await api.completeUpload(ticket.source_file_id);
    expect((await api.listPages(project.id)).map((p) => p.status)).toEqual(['pending', 'pending', 'pending']);

    expect(await api.getUpload(ticket.source_file_id)).toMatchObject({ status: 'processing', page_count: 3, pages_ready: 1 });
    await api.getUpload(ticket.source_file_id);
    expect(await api.getUpload(ticket.source_file_id)).toMatchObject({ status: 'done', pages_ready: 3 });

    const pages = await api.listPages(project.id);
    expect(pages.map((p) => p.page_number)).toEqual([1, 2, 3]);
    expect(pages.every((p) => p.status === 'ready' && p.width_px === MOCK_PLAN.width && p.scale === null)).toBe(true);
  });

  it('simulates the DWG conversion with a hand-written, valid minimal PDF', async () => {
    const api = createMockClient();
    const blob = await api.convertDwg(new File([new Uint8Array(10)], 'plano.dwg'));
    expect(blob.type).toBe('application/pdf');
    expect(blob.size).toBeGreaterThan(0);
    const text = await blob.text();
    expect(text.startsWith('%PDF-1.4\n')).toBe(true);
    expect(text.endsWith('%%EOF\n')).toBe(true);
    // Every xref entry points at the start of its object, and startxref at the table.
    const startxref = Number(/startxref\n(\d+)\n/.exec(text)?.[1]);
    expect(text.slice(startxref, startxref + 4)).toBe('xref');
    const offsets = [...text.slice(startxref).matchAll(/^(\d{10}) 00000 n $/gm)].map((match) => Number(match[1]));
    expect(offsets).toHaveLength(3);
    offsets.forEach((offset, index) => expect(text.slice(offset).startsWith(`${index + 1} 0 obj`)).toBe(true));
    // The client has no cost for a DWG that does not exist, and it can be uploaded as a PDF.
    const project = await api.createProject('Obra');
    await expect(api.createUpload(project.id, { name: 'plano.pdf', mime: 'application/pdf', size: blob.size })).resolves.toBeDefined();
  });

  it('aborts the simulated conversion when asked', async () => {
    const api = createMockClient({ delayMs: 5 });
    const controller = new AbortController();
    const pending = api.convertDwg(new File([new Uint8Array(10)], 'plano.dwg'), controller.signal);
    controller.abort();
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('completing twice does not duplicate pages', async () => {
    const { api, project, ticket } = await projectWithPage();
    await expect(api.completeUpload(ticket.source_file_id)).resolves.toEqual({ source_file_id: ticket.source_file_id });
    expect(await api.listPages(project.id)).toHaveLength(1);
    expect(await api.getUpload(ticket.source_file_id)).toMatchObject({ status: 'done', pages_ready: 1 });
  });
});

describe('mock api: conditions', () => {
  it('uses the default quantity of the kind and keeps sort order', async () => {
    const api = createMockClient();
    const project = await api.createProject('Obra');
    const a = await api.createCondition(project.id, { name: 'Muro', kind: 'linear' });
    const b = await api.createCondition(project.id, { name: 'Radier', kind: 'area' });
    expect(a.quantities).toEqual([{ type: 'lineLength', uom: 'LF' }]);
    expect(b.sort_index).toBe(1);
    expect((await api.listConditions(project.id)).map((c) => c.name)).toEqual(['Muro', 'Radier']);
  });

  it('rejects a duplicate name of the same kind, case-insensitive', async () => {
    const api = createMockClient();
    const project = await api.createProject('Obra');
    await api.createCondition(project.id, { name: 'Muro', kind: 'linear' });
    await expect(api.createCondition(project.id, { name: 'muro', kind: 'linear' })).rejects.toMatchObject({
      status: 409,
      code: 'duplicate_condition',
    });
    await expect(api.createCondition(project.id, { name: 'Muro', kind: 'area' })).resolves.toMatchObject({ kind: 'area' });
  });

  it('rejects a quantity outside the matrix', async () => {
    const api = createMockClient();
    const project = await api.createProject('Obra');
    await expect(
      api.createCondition(project.id, { name: 'Muro', kind: 'linear', quantities: [{ type: 'lineLength', uom: 'SM' }] }),
    ).rejects.toMatchObject({ status: 422, code: 'invalid_quantities' });
  });

  it('deleting a condition removes its shapes', async () => {
    const { api, project, page } = await projectWithPage();
    const muro = await api.createCondition(project.id, { name: 'Muro', kind: 'linear' });
    await api.shapesBatch(page.id, { upserts: [lineOf(10, page.id, muro.id)], deletes: [] });
    await api.deleteCondition(muro.id);
    expect((await api.getTakeoff(page.id)).shapes).toEqual([]);
  });
});

describe('mock api: takeoff and quantities', () => {
  it('reports "not measured" without a scale, never a number', async () => {
    const { api, project, page } = await projectWithPage();
    const muro = await api.createCondition(project.id, { name: 'Muro', kind: 'linear', quantities: [{ type: 'lineLength', uom: 'LM' }] });
    const result = await api.shapesBatch(page.id, { upserts: [lineOf(10, page.id, muro.id)], deletes: [] });
    expect(result.measurements).toEqual([
      { condition_id: muro.id, qkey: 'lineLength.LM', value: null, reason: 'missing_scale', warnings: [] },
    ]);
  });

  it('measures a 10 m line at 1:100 and recalculates when the scale changes', async () => {
    const { api, project, page } = await projectWithPage();
    const muro = await api.createCondition(project.id, { name: 'Muro', kind: 'linear', quantities: [{ type: 'lineLength', uom: 'LM' }] });
    await api.shapesBatch(page.id, { upserts: [lineOf(10, page.id, muro.id)], deletes: [] });

    const at100 = await api.setPageScale(page.id, { value: 12 / 100, source: 'preset' });
    expect(at100.page.scale).toEqual({ value: 0.12, custom_value: null, source: 'preset' });
    expect(at100.measurements[0].value).toBeCloseTo(10, 3);

    const at50 = await api.setPageScale(page.id, { value: 12 / 50, source: 'preset' });
    expect(at50.measurements[0].value).toBeCloseTo(5, 3);

    const cleared = await api.clearPageScale(page.id);
    expect(cleared.measurements[0]).toMatchObject({ value: null, reason: 'missing_scale' });
  });

  it('counts without a scale and discounts backouts from an area', async () => {
    const { api, project, page } = await projectWithPage();
    const luminaria = await api.createCondition(project.id, { name: 'Luminarias', kind: 'count' });
    const radier = await api.createCondition(project.id, { name: 'Radier', kind: 'area', quantities: [{ type: 'areaBackouts', uom: 'SM' }, { type: 'areaNoBackouts', uom: 'SM' }] });
    const count = await api.shapesBatch(page.id, {
      upserts: [0.2, 0.4, 0.6].map((x) => ({ id: crypto.randomUUID(), page_id: page.id, condition_id: luminaria.id, type: 'countItem' as const, points: [{ x, y: 0.5 }], meta: {}, z_index: 0 })),
      deletes: [],
    });
    expect(count.measurements[0]).toMatchObject({ qkey: 'count.EA', value: 3 });

    await api.setPageScale(page.id, { value: 12 / 100, source: 'preset' });
    const side = (meters: number) => (meters / 100 / 0.0254) * MOCK_PLAN.dpi;
    const square = (meters: number, x0: number, y0: number) => {
      const w = side(meters) / MOCK_PLAN.width;
      const h = side(meters) / MOCK_PLAN.height;
      return [{ x: x0, y: y0 }, { x: x0 + w, y: y0 }, { x: x0 + w, y: y0 + h }, { x: x0, y: y0 + h }];
    };
    const area = await api.shapesBatch(page.id, {
      upserts: [{ id: crypto.randomUUID(), page_id: page.id, condition_id: radier.id, type: 'polygon', points: square(10, 0.1, 0.1), meta: { backouts: [square(2, 0.12, 0.12)] }, z_index: 0 }],
      deletes: [],
    });
    const byKey = Object.fromEntries(area.measurements.map((m) => [m.qkey, m.value]));
    expect(byKey['areaNoBackouts.SM']).toBeCloseTo(100, 2);
    expect(byKey['areaBackouts.SM']).toBeCloseTo(96, 2);
  });

  it('is transactional: one invalid shape writes nothing and names its index', async () => {
    const { api, project, page } = await projectWithPage();
    const muro = await api.createCondition(project.id, { name: 'Muro', kind: 'linear' });
    const bad: Shape = { ...lineOf(5, page.id, muro.id), type: 'polygon' };
    await expect(api.shapesBatch(page.id, { upserts: [lineOf(5, page.id, muro.id), bad], deletes: [] })).rejects.toMatchObject({
      status: 422,
      code: 'invalid_shape',
      details: { index: 1 },
    });
    expect((await api.getTakeoff(page.id)).shapes).toEqual([]);

    const outside: Shape = { ...lineOf(5, page.id, muro.id), points: [{ x: 0.5, y: 0.5 }, { x: 1.2, y: 0.5 }] };
    await expect(api.shapesBatch(page.id, { upserts: [outside], deletes: [] })).rejects.toMatchObject({ code: 'invalid_shape' });
  });

  it('upserts by id, deletes, and returns only the affected conditions', async () => {
    const { api, project, page } = await projectWithPage();
    const muro = await api.createCondition(project.id, { name: 'Muro', kind: 'linear' });
    const cerco = await api.createCondition(project.id, { name: 'Cerco', kind: 'linear' });
    const line = lineOf(10, page.id, muro.id);
    await api.shapesBatch(page.id, { upserts: [line, lineOf(4, page.id, cerco.id)], deletes: [] });
    await api.shapesBatch(page.id, { upserts: [line], deletes: [] });
    expect((await api.getTakeoff(page.id)).shapes).toHaveLength(2);

    const result = await api.shapesBatch(page.id, { upserts: [], deletes: [line.id] });
    expect(result.shapes).toEqual([]);
    expect(result.measurements.map((m) => m.condition_id)).toEqual([muro.id]);
    expect((await api.getTakeoff(page.id)).shapes).toHaveLength(1);
  });

  it('totals the project and separates measured from unmeasured pages', async () => {
    const api = createMockClient({ seed: true });
    const project = await api.getProject(MOCK_SEED.projectId);
    const totals = await api.listQuantities(project.id);
    const muro = totals.find((t) => t.qkey === 'lineLength.LM');
    // The outline of the sample plan is 13.200 px long: 66 in of paper at 200 DPI, 167,64 m at 1:100.
    expect(muro).toMatchObject({ name: 'Muro perimetral', measured_pages: 1, unmeasured_pages: 0 });
    expect(muro?.total).toBeCloseTo(167.64, 1);
    expect(totals.find((t) => t.qkey === 'count.EA')?.total).toBe(5);
  });
});

describe('mock api: the residential building sample', () => {
  const M = 39.3701;

  async function buildingTotals(api: ReturnType<typeof createMockClient>, pageId: string) {
    const conditions = await api.listConditions(MOCK_SEED.buildingProjectId);
    const { measurements } = await api.getTakeoff(pageId);
    const byName = (name: string, key: string) => {
      const condition = conditions.find((c) => c.name === name);
      return measurements.find((m) => m.condition_id === condition?.id && m.qkey === key)?.value ?? null;
    };
    return { conditions, byName };
  }

  it('seeds the building first, with its six ready sheets at 1:100 (three of architecture and structure, three examples of other specialties)', async () => {
    const api = createMockClient({ seed: true });
    expect((await api.listProjects())[0]).toMatchObject({ id: MOCK_SEED.buildingProjectId, name: 'Edificio Las Araucarias' });
    const pages = await api.listPages(MOCK_SEED.buildingProjectId);
    expect(pages.map((p) => [p.id, p.name, p.status])).toEqual([
      [MOCK_SEED.buildingPageIds[0], 'A-101 Planta piso tipo (rev. A)', 'ready'],
      [MOCK_SEED.buildingPageIds[1], 'A-101 Planta piso tipo (rev. B)', 'ready'],
      [MOCK_SEED.buildingPageIds[2], 'E-201 Planta de fundaciones', 'ready'],
      [MOCK_SEED.layerPageIds[0], 'ELE-101 Planta eléctrica piso tipo (Ejemplo)', 'ready'],
      [MOCK_SEED.layerPageIds[1], 'SAN-101 Planta sanitaria piso tipo (Ejemplo)', 'ready'],
      [MOCK_SEED.layerPageIds[2], 'PAV-101 Pavimentación y veredas (Ejemplo)', 'ready'],
    ]);
    for (const page of pages) expect(page.scale).toEqual({ value: 12 / 100, custom_value: null, source: 'preset' });
  });

  it('keeps the neighbourhood hall as it was', async () => {
    const api = createMockClient({ seed: true });
    const names = (await api.listConditions(MOCK_SEED.projectId)).map((c) => c.name);
    expect(names).toEqual(['Muro perimetral', 'Radier', 'Luminarias']);
    expect((await api.listPages(MOCK_SEED.projectId)).map((p) => p.id)).toEqual(MOCK_SEED.pageIds);
  });

  it('gives the conditions their height and thickness in inches', async () => {
    const api = createMockClient({ seed: true });
    const conditions = await api.listConditions(MOCK_SEED.buildingProjectId);
    const get = (name: string) => conditions.find((c) => c.name === name);
    expect(get('Muro de hormigón e=20 cm')).toMatchObject({ kind: 'linear', color: expect.any(String) });
    expect(get('Muro de hormigón e=20 cm')?.height_in).toBeCloseTo(2.4 * M, 2);
    expect(get('Muro de hormigón e=20 cm')?.width_in).toBeCloseTo(0.2 * M, 2);
    expect(get('Tabique e=10 cm')?.height_in).toBeCloseTo(2.4 * M, 2);
    expect(get('Pilar 30×30')).toMatchObject({ kind: 'count' });
    expect(get('Pilar 30×30')?.width_in).toBeCloseTo(0.3 * M, 2);
    expect(get('Pilar 30×30')?.depth_in).toBeCloseTo(0.3 * M, 2);
    expect(get('Losa e=15 cm')?.height_in).toBeCloseTo(0.15 * M, 2);
    expect(get('Radier e=10 cm')?.height_in).toBeCloseTo(0.1 * M, 2);
    expect(get('Puertas')?.kind).toBe('count');
    expect(get('Artefactos sanitarios')?.kind).toBe('count');
    expect(new Set(conditions.map((c) => c.color)).size).toBe(conditions.length);
  });

  it('measures believable quantities on rev. A', async () => {
    const api = createMockClient({ seed: true });
    const { byName } = await buildingTotals(api, MOCK_SEED.buildingPageIds[0]);
    expect(byName('Muro de hormigón e=20 cm', 'lineLength.LM')).toBeCloseTo(162.2, 1);
    expect(byName('Muro de hormigón e=20 cm', 'surfaceAreaSingleSide.SM')).toBeCloseTo(162.2 * 2.4, 1);
    expect(byName('Muro de hormigón e=20 cm', 'volume.M3')).toBeCloseTo(162.2 * 2.4 * 0.2, 1);
    expect(byName('Tabique e=10 cm', 'lineLength.LM')).toBeCloseTo(52.3, 1);
    expect(byName('Pilar 30×30', 'count.EA')).toBe(10);
    expect(byName('Pilar 30×30', 'volume.M3')).toBeCloseTo(10 * 0.3 * 0.3 * 2.4, 2);
    expect(byName('Losa e=15 cm', 'areaBackouts.SM')).toBeCloseTo(28 * 14 - 2.2 * 4.2 - 1.8 * 2, 1);
    expect(byName('Losa e=15 cm', 'volume.M3')).toBeCloseTo(28 * 14 * 0.15, 1);
    expect(byName('Puertas', 'count.EA')).toBe(21);
    expect(byName('Artefactos sanitarios', 'count.EA')).toBe(24);
  });

  it('measures different quantities on rev. B: longer partitions, one more column, two fewer fixtures', async () => {
    const api = createMockClient({ seed: true });
    const a = (await buildingTotals(api, MOCK_SEED.buildingPageIds[0])).byName;
    const b = (await buildingTotals(api, MOCK_SEED.buildingPageIds[1])).byName;
    expect(b('Tabique e=10 cm', 'lineLength.LM')).toBeCloseTo((a('Tabique e=10 cm', 'lineLength.LM') ?? 0) + 6 * 0.8, 1);
    expect(b('Pilar 30×30', 'count.EA')).toBe((a('Pilar 30×30', 'count.EA') ?? 0) + 1);
    expect(b('Artefactos sanitarios', 'count.EA')).toBe((a('Artefactos sanitarios', 'count.EA') ?? 0) - 2);
    expect(b('Losa e=15 cm', 'areaBackouts.SM')).toBeLessThan(a('Losa e=15 cm', 'areaBackouts.SM') ?? 0);
    // What the revision does not touch stays equal.
    expect(b('Muro de hormigón e=20 cm', 'lineLength.LM')).toBeCloseTo(a('Muro de hormigón e=20 cm', 'lineLength.LM') ?? 0, 6);
    expect(b('Puertas', 'count.EA')).toBe(a('Puertas', 'count.EA'));
  });

  it('measures the raft on the foundations sheet and draws each sheet with its own plan', async () => {
    const api = createMockClient({ seed: true });
    const { byName } = await buildingTotals(api, MOCK_SEED.buildingPageIds[2]);
    expect(byName('Radier e=10 cm', 'areaNoBackouts.SM')).toBeCloseTo(29 * 15, 1);
    expect(byName('Radier e=10 cm', 'volume.M3')).toBeCloseTo(29 * 15 * 0.1, 1);

    const [a, b, e] = await Promise.all(MOCK_SEED.buildingPageIds.map((id) => api.getPage(id)));
    const urls = [a, b, e, await api.getPage(MOCK_SEED.pageIds[0])].map((page) => api.pageImageUrl(page));
    expect(new Set(urls).size).toBe(4);
    expect(decodeURIComponent(urls[3])).toContain('SALA 1');
    expect(decodeURIComponent(urls[0])).not.toContain('SALA 1');
  });

  it('draws a metric grid on both sample plans: a line every metre, a firmer one every 5 m', async () => {
    const api = createMockClient({ seed: true });
    for (const id of [MOCK_SEED.pageIds[0], MOCK_SEED.buildingPageIds[0]]) {
      const svg = decodeURIComponent(api.pageImageUrl(await api.getPage(id)).split(',')[1]);
      const px = 200 / 0.0254 / 100;
      const x = (k: number) => Math.round(k * px * 10) / 10;
      expect(svg).toContain(`M${x(5)} 300V4500`);
      expect(svg).toContain(`M${x(10)} 300V4500`);
      expect(svg).toContain(`M${x(6)} 300V4500`);
      expect(svg).toContain(`M300 ${x(7)}H6900`);
    }
  });

  it('keeps every drawn shape inside the sheet', async () => {
    const api = createMockClient({ seed: true });
    for (const id of MOCK_SEED.buildingPageIds) {
      const { shapes } = await api.getTakeoff(id);
      expect(shapes.length).toBeGreaterThan(0);
      for (const shape of shapes) {
        for (const point of [...shape.points, ...(shape.meta.backouts ?? []).flat()]) {
          expect(point.x).toBeGreaterThanOrEqual(0);
          expect(point.x).toBeLessThanOrEqual(1);
          expect(point.y).toBeGreaterThanOrEqual(0);
          expect(point.y).toBeLessThanOrEqual(1);
        }
      }
    }
  });
});

describe('mock api: exports', () => {
  const decode = (url: string) => decodeURIComponent(url.slice(url.indexOf(',') + 1));

  it('serves a real CSV with the totals as a data URL', async () => {
    const api = createMockClient({ seed: true });
    const project = await api.getProject(MOCK_SEED.projectId);
    const totals = await api.listQuantities(project.id);
    const url = api.exportCsvUrl(project.id);
    expect(url).toMatch(/^data:text\/csv;charset=utf-8,/);
    const lines = decode(url).trim().split('\r\n');
    expect(lines[0]).toBe('condition,kind,quantity,total,measured_pages,unmeasured_pages');
    expect(lines).toHaveLength(totals.length + 1);
    expect(lines[1]).toContain(totals[0].name);
  });

  it('writes an empty total as an empty cell and quotes names with commas', async () => {
    const { api, project, page } = await projectWithPage();
    const muro = await api.createCondition(project.id, { name: 'Muro, exterior', kind: 'linear', quantities: [{ type: 'lineLength', uom: 'LM' }] });
    await api.shapesBatch(page.id, { upserts: [lineOf(10, page.id, muro.id)], deletes: [] });
    const lines = decode(api.exportCsvUrl(project.id)).trim().split('\r\n');
    expect(lines[1]).toBe('"Muro, exterior",linear,lineLength.LM,,0,1');
  });

  it('serves plain-text stand-ins for the Excel and the PDF', async () => {
    const api = createMockClient({ seed: true });
    const project = await api.getProject(MOCK_SEED.projectId);
    expect(decode(api.exportXlsxUrl(project.id))).toContain('Simulated Excel export');
    expect(api.exportPdfUrl('g1')).toMatch(/^data:text\/plain/);
    expect(decode(api.exportPdfUrl('g1'))).toContain('g1');
  });
});
