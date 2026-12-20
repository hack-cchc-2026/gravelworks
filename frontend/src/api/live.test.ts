// @vitest-environment node
/**
 * Contract check against a running backend. Skipped unless VITE_LIVE_API is set:
 *
 *   VITE_LIVE_API=http://127.0.0.1:8000 npx vitest run src/api/live.test.ts
 *
 * It writes a project named "Contrato <timestamp>" in that backend, so point it
 * at a local or test instance, never at shared demo data.
 * Cubicación additionally requires VITE_LIVE_FIXTURE_CUBICACION=1 and a local backend
 * started with GW_CUBICACION_RUNNER=fixture (never a model or a deployed project).
 */
import { describe, expect, it } from 'vitest';
import { ApiError } from './errors';
import { isRunning } from './cubicacion';
import { createHttpClient, type PutTransport } from './http';
import { minimalPdf } from './mockDwgPdf';
import { scopedClient } from './scope';
import type { Condition, Page, Shape } from './types';

const ORIGIN = String(import.meta.env.VITE_LIVE_API ?? '').replace(/\/$/, '');

/** A gray PNG of the given size, built by hand so the test needs no fixture file. */
async function grayPng(width: number, height: number): Promise<Blob> {
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (bytes: Uint8Array) => {
    let c = 0xffffffff;
    for (const b of bytes) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, data: Uint8Array) => {
    const out = new Uint8Array(12 + data.length);
    const view = new DataView(out.buffer);
    view.setUint32(0, data.length);
    out.set(new TextEncoder().encode(type), 4);
    out.set(data, 8);
    view.setUint32(8 + data.length, crc(out.subarray(4, 8 + data.length)));
    return out;
  };
  const header = new Uint8Array(13);
  const headerView = new DataView(header.buffer);
  headerView.setUint32(0, width);
  headerView.setUint32(4, height);
  header.set([8, 0, 0, 0, 0], 8); // 8 bits, grayscale
  const raw = new Uint8Array((width + 1) * height).fill(230);
  for (let y = 0; y < height; y += 1) raw[y * (width + 1)] = 0;
  const deflated = new Uint8Array(
    await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer(),
  );
  const parts = [
    new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', header),
    chunk('IDAT', deflated),
    chunk('IEND', new Uint8Array()),
  ];
  return new Blob(parts, { type: 'image/png' });
}

const fetchPut: PutTransport = async ({ url, method, headers, body, onProgress }) => {
  const response = await fetch(new URL(url, ORIGIN), { method, headers, body });
  onProgress?.({ loaded: body.size, total: body.size });
  return { status: response.status, body: await response.text() };
};

const keys = (value: object) => Object.keys(value).sort();

describe.skipIf(!ORIGIN)('contract against a live backend', () => {
  const api = createHttpClient({ baseUrl: `${ORIGIN}/api`, putTransport: fetchPut });
  let projectId = '';
  let page: Page;
  let wall: Condition;
  let slab: Condition;
  let lamp: Condition;

  it('creates a project and lists it', async () => {
    const project = await api.createProject(`Contrato ${new Date().toISOString()}`);
    expect(keys(project)).toEqual(['created_at', 'id', 'name']);
    projectId = project.id;
    expect((await api.listProjects()).some((p) => p.id === projectId)).toBe(true);
    expect((await api.getProject(projectId)).name).toBe(project.name);
  });

  it('uploads an image in three steps and gets a ready page', async () => {
    const file = await grayPng(1600, 1200);
    const target = await api.createUpload(projectId, { name: 'A-101.png', mime: 'image/png', size: file.size });
    expect(keys(target)).toEqual(['headers', 'method', 'source_file_id', 'upload_url']);
    expect(target.method).toBe('PUT');
    await api.putFile(target, file);
    expect(await api.completeUpload(target.source_file_id)).toEqual({ source_file_id: target.source_file_id });

    let status = await api.getUpload(target.source_file_id);
    for (let i = 0; i < 60 && status.status !== 'done' && status.status !== 'failed'; i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 250));
      status = await api.getUpload(target.source_file_id);
    }
    expect(keys(status)).toEqual(['error', 'page_count', 'pages_ready', 'status']);
    expect(status).toMatchObject({ status: 'done', page_count: 1, pages_ready: 1, error: null });

    const pages = await api.listPages(projectId);
    expect(pages).toHaveLength(1);
    page = pages[0];
    expect(keys(page)).toEqual(
      ['dpi', 'height_px', 'id', 'image_url', 'name', 'page_number', 'project_id', 'scale', 'status', 'width_px'],
    );
    expect(page).toMatchObject({ status: 'ready', width_px: 1600, height_px: 1200, scale: null, page_number: 1 });

    const image = await fetch(new URL(api.pageImageUrl(page), ORIGIN));
    expect(image.status).toBe(200);
    expect(image.headers.get('content-type')).toMatch(/^image\//);
  });

  it('renames the page and sets a metric scale', async () => {
    expect((await api.renamePage(page.id, 'A-101 Planta')).name).toBe('A-101 Planta');
    const scaled = await api.setPageScale(page.id, { value: 12 / 100, source: 'preset' });
    expect(keys(scaled)).toEqual(['measurements', 'page']);
    expect(scaled.page.scale).toMatchObject({ value: 0.12, source: 'preset' });
    expect(keys(scaled.page.scale!)).toEqual(['custom_value', 'source', 'value']);
  });

  it('creates conditions of the three kinds with metric quantities', async () => {
    wall = await api.createCondition(projectId, {
      name: 'Muro',
      kind: 'linear',
      color: '#D9480F',
      height_in: 94.488,
      quantities: [
        { type: 'lineLength', uom: 'LM' },
        { type: 'surfaceAreaSingleSide', uom: 'SM' },
      ],
    });
    expect(keys(wall)).toEqual([
      'color', 'depth_in', 'diameter_in', 'drop_run_in', 'height_in', 'id', 'kind', 'name', 'notes',
      'project_id', 'quantities', 'slope_pct', 'sort_index', 'width_in',
    ]);
    slab = await api.createCondition(projectId, {
      name: 'Radier',
      kind: 'area',
      height_in: 3.937,
      quantities: [
        { type: 'areaBackouts', uom: 'SM' },
        { type: 'volume', uom: 'M3' },
      ],
    });
    lamp = await api.createCondition(projectId, { name: 'Luminarias', kind: 'count' });
    expect(lamp.quantities).toEqual([{ type: 'count', uom: 'EA' }]);
    expect((await api.listConditions(projectId)).map((c) => c.name)).toEqual(['Muro', 'Radier', 'Luminarias']);

    await expect(api.createCondition(projectId, { name: 'Muro', kind: 'linear' })).rejects.toMatchObject({
      status: 409,
      code: 'duplicate_condition',
    });
    await expect(
      api.createCondition(projectId, { name: 'Malo', kind: 'count', quantities: [{ type: 'lineLength', uom: 'LM' }] }),
    ).rejects.toBeInstanceOf(ApiError);
  });

  it('writes shapes in one batch and measures them', async () => {
    const shape = (condition: Condition, type: Shape['type'], points: Shape['points'], meta: Shape['meta'] = {}): Shape => ({
      id: crypto.randomUUID(),
      page_id: page.id,
      condition_id: condition.id,
      type,
      points,
      meta,
      z_index: 0,
    });
    // 1600 px at 200 DPI and 1:100 is 20,32 m wide: half the width is 10,16 m.
    const line = shape(wall, 'line', [{ x: 0.25, y: 0.5 }, { x: 0.75, y: 0.5 }]);
    const area = shape(slab, 'polygon', [{ x: 0.25, y: 0.25 }, { x: 0.75, y: 0.25 }, { x: 0.75, y: 0.75 }, { x: 0.25, y: 0.75 }]);
    const count = shape(lamp, 'countItem', [{ x: 0.5, y: 0.5 }]);
    const written = await api.shapesBatch(page.id, { upserts: [line, area, count], deletes: [] });
    expect(keys(written)).toEqual(['measurements', 'shapes']);
    expect(written.shapes).toHaveLength(3);
    expect(keys(written.shapes[0])).toEqual(['condition_id', 'id', 'meta', 'page_id', 'points', 'type', 'z_index']);

    const takeoff = await api.getTakeoff(page.id);
    expect(keys(takeoff)).toEqual(['measurements', 'page', 'shapes']);
    expect(takeoff.shapes).toHaveLength(3);
    const value = (qkey: string) => takeoff.measurements.find((m) => m.qkey === qkey)?.value;
    expect(keys(takeoff.measurements[0])).toEqual(['condition_id', 'qkey', 'reason', 'value', 'warnings']);
    expect(value('lineLength.LM')).toBeCloseTo(10.16, 2);
    expect(value('count.EA')).toBe(1);

    const totals = await api.listQuantities(projectId);
    expect(keys(totals[0])).toEqual(
      ['condition_id', 'kind', 'measured_pages', 'name', 'qkey', 'total', 'unmeasured_pages', 'warnings'],
    );
    expect(totals.find((t) => t.qkey === 'lineLength.LM')?.total).toBeCloseTo(10.16, 2);

    const afterDelete = await api.shapesBatch(page.id, { upserts: [], deletes: [count.id] });
    expect(afterDelete.shapes).toEqual([]);
    expect((await api.getTakeoff(page.id)).shapes).toHaveLength(2);
  });

  it('stops measuring when the scale is cleared', async () => {
    const cleared = await api.clearPageScale(page.id);
    expect(cleared.page.scale).toBeNull();
    const line = cleared.measurements.find((m) => m.qkey === 'lineLength.LM');
    expect(line).toMatchObject({ value: null, reason: 'missing_scale' });
  });

  it('edits and deletes a condition, and serves the CSV export', async () => {
    const patched = await api.updateCondition(wall.id, { name: 'Muro de albañilería' });
    expect(keys(patched)).toEqual(['condition', 'measurements']);
    expect(patched.condition.name).toBe('Muro de albañilería');

    const csv = await fetch(new URL(api.exportCsvUrl(projectId), ORIGIN));
    expect(csv.status).toBe(200);
    expect(csv.headers.get('content-type')).toMatch(/csv/);

    await api.deleteCondition(lamp.id);
    expect((await api.listConditions(projectId)).map((c) => c.id)).not.toContain(lamp.id);
    await expect(api.getPage('00000000-0000-4000-8000-000000000000')).rejects.toMatchObject({ status: 404 });
  });
});

/** Independent of the ordinary live tests: these use an intentionally free runner on the local machine. */
describe.skipIf(!/^http:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?$/.test(ORIGIN) || import.meta.env.VITE_LIVE_FIXTURE_CUBICACION !== '1')('cubicación contract against a local fixture backend (INI-047)', () => {
  it('opens, scopes, edits and closes a manual draft without changing the mother or the manual takeoff', async () => {
    const api = createHttpClient({ baseUrl: `${ORIGIN}/api`, putTransport: fetchPut });
    const project = await api.createProject(`Contrato cubicación ${new Date().toISOString()}`);
    const pid = project.id;
    const bytes = minimalPdf();
    const file = new Blob([new Uint8Array(bytes).buffer], { type: 'application/pdf' });
    const target = await api.createUpload(pid, { name: 'A-101.pdf', mime: 'application/pdf', size: file.size });
    await api.putFile(target, file);
    await api.completeUpload(target.source_file_id);
    let status = await api.getUpload(target.source_file_id);
    for (let i = 0; i < 60 && status.status !== 'done' && status.status !== 'failed'; i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 250));
      status = await api.getUpload(target.source_file_id);
    }
    expect(status.status).toBe('done');
    const source = (await api.cubicacion.listSources(pid)).find((candidate) => candidate.status === 'ready')!;
    const motherSummary = await api.cubicacion.createRevision(pid, { sources: [{ version_id: source.version_id, role: 'drawing' }] }, crypto.randomUUID());
    // The backend runs the revision in the background: poll until it leaves pending/running.
    let mother = await api.cubicacion.getRevision(pid, motherSummary.id);
    for (let i = 0; i < 80 && isRunning(mother.status); i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 250));
      mother = await api.cubicacion.getRevision(pid, motherSummary.id);
    }
    expect(mother.status).toBe('completed');
    if (mother.status !== 'completed') throw new Error('Expected the immediate fixture result; do not run this test with an agent backend');
    expect(mother.result.items.find((item) => item.id === '1.2')?.quantity).toBe(164);
    const page = (await api.listPages(pid))[0];
    const manual = await api.createCondition(pid, { name: 'Manual', kind: 'count' });
    const key = crypto.randomUUID();
    const draft = await api.cubicacion.editRevision(pid, mother.id, key);
    expect(draft).toMatchObject({ origin: 'manual', status: 'draft', based_on_revision_id: mother.id });
    expect((await api.cubicacion.editRevision(pid, mother.id, key)).id).toBe(draft.id);
    const scoped = scopedClient(api, { cubicacionRevisionId: draft.id });
    expect((await api.cubicacion.getRevision(pid, draft.id)).result).toBeNull();
    const c = await scoped.createCondition(pid, { name: 'Draft count', kind: 'count' });
    const shape = { id: crypto.randomUUID(), page_id: page.id, condition_id: c.id, type: 'countItem' as const, points: [{ x: 0.5, y: 0.5 }], meta: {}, z_index: 0 };
    await scoped.shapesBatch(page.id, { upserts: [shape], deletes: [] });
    const takeoff = await scoped.getTakeoff(page.id);
    expect(takeoff.measurements.find((m) => m.condition_id === c.id)?.value).toBe(1);
    expect((await api.getTakeoff(page.id)).shapes).toEqual([]);
    expect((await api.listConditions(pid)).map((x) => x.id)).toEqual([manual.id]);

    const feedback = await api.cubicacion.createFeedback(pid, draft.id, { target: { type: 'item', id: '1.2' }, action: 'edit_quantity', corrected_quantity: 166, corrected_unit: 'ml', rationale: 'Predio de 35 × 48 m' }, crypto.randomUUID());
    const closed = await api.cubicacion.closeRevision(pid, draft.id);
    expect(closed.status).toBe('completed');
    if (closed.status !== 'completed') throw new Error('not closed');
    expect(closed.result.items.find((x) => x.id === '1.2')).toMatchObject({ quantity: 166, status: 'estimated' });
    expect(closed.result.feedback_outcomes).toContainEqual(expect.objectContaining({ feedback_id: feedback.id, status: 'applied' }));
    expect((await api.cubicacion.getRevision(pid, mother.id)).result).toEqual(mother.result);
    expect((await api.listConditions(pid)).map((x) => x.id)).toEqual([manual.id]);
    // A closed revision is still read (what it measured), but no longer written.
    const closedTakeoff = await scoped.getTakeoff(page.id);
    expect(closedTakeoff.shapes.map((x) => x.id)).toEqual([shape.id]);
    expect((await scoped.listConditions(pid)).map((x) => x.id)).toEqual([c.id]);
    await expect(scoped.shapesBatch(page.id, { upserts: [], deletes: [shape.id] })).rejects.toMatchObject({ status: 409, code: 'revision_not_draft' });
  }, 30000);
});
