import { describe, expect, it } from 'vitest';
import { createMockClient } from './mock';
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
    expect(seeded).toHaveLength(1);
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
    const [project] = await api.listProjects();
    const totals = await api.listQuantities(project.id);
    const muro = totals.find((t) => t.qkey === 'lineLength.LM');
    // The outline of the sample plan is 13.200 px long: 66 in of paper at 200 DPI, 167,64 m at 1:100.
    expect(muro).toMatchObject({ name: 'Muro perimetral', measured_pages: 1, unmeasured_pages: 0 });
    expect(muro?.total).toBeCloseTo(167.64, 1);
    expect(totals.find((t) => t.qkey === 'count.EA')?.total).toBe(5);
  });
});

describe('mock api: exports', () => {
  const decode = (url: string) => decodeURIComponent(url.slice(url.indexOf(',') + 1));

  it('serves a real CSV with the totals as a data URL', async () => {
    const api = createMockClient({ seed: true });
    const [project] = await api.listProjects();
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
    const [project] = await api.listProjects();
    expect(decode(api.exportXlsxUrl(project.id))).toContain('Simulated Excel export');
    expect(api.exportPdfUrl('g1')).toMatch(/^data:text\/plain/);
    expect(decode(api.exportPdfUrl('g1'))).toContain('g1');
  });
});
