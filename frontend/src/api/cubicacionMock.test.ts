import { describe, expect, it } from 'vitest';
import type { CreateRevisionInput, CubicacionApi } from './cubicacion';
import { createMockCubicacion, MOCK_SOURCES, SEEDED_REVISION_ID } from './cubicacionMock';
import { createMockClient, MOCK_SEED } from './mock';

const PROJECT = MOCK_SEED.projectId;
const ready = MOCK_SOURCES.filter((source) => source.status === 'ready');
const allReady = ready.map((source) => ({ version_id: source.version_id, role: source.allowed_roles[0] })) as CreateRevisionInput['sources'];

/** Asks for the revision until it is no longer running. */
async function settle(api: CubicacionApi, revisionId: string) {
  for (let i = 0; i < 10; i += 1) {
    const revision = await api.getRevision(PROJECT, revisionId);
    if (revision.status !== 'pending' && revision.status !== 'running') return revision;
  }
  throw new Error('still running');
}

describe('mock cubicación', () => {
  it('lists the sixteen fixture sources ready and two that cannot be chosen', async () => {
    const { cubicacion } = createMockClient({ seed: true });
    const sources = await cubicacion.listSources(PROJECT);
    expect(sources.filter((source) => source.status === 'ready')).toHaveLength(16);
    expect(sources.filter((source) => source.status !== 'ready').map((source) => source.status)).toEqual(['processing', 'unsupported']);
  });

  it('starts with the completed Los Aromos revision, whose ARQ-01 evidence opens a sheet of the project', async () => {
    const { cubicacion } = createMockClient({ seed: true });
    expect(await cubicacion.listRevisions(PROJECT)).toMatchObject([{ id: SEEDED_REVISION_ID, revision_number: 1, status: 'completed', origin: 'agent' }]);
    const revision = await cubicacion.getRevision(PROJECT, SEEDED_REVISION_ID);
    if (revision.status !== 'completed') throw new Error('not completed');
    expect(revision.result.items.find((item) => item.id === '1.2')).toMatchObject({ quantity: 164, unit: 'ml', status: 'estimated' });
    const linked = revision.result.evidence.filter((evidence) => evidence.page_id);
    expect(linked.length).toBeGreaterThan(0);
    expect(linked.every((evidence) => evidence.locator.startsWith('ARQ-01'))).toBe(true);
    expect(revision.result.evidence.find((evidence) => evidence.id === 'evidence-1.2-3')?.page_id).toBeUndefined();
  });

  it('goes pending → running → completed, refuses a second one while it runs and repeats an idempotent create', async () => {
    const { cubicacion } = createMockClient({ seed: true, cubicacion: { pollsToComplete: 3 } });
    const created = await cubicacion.createRevision(PROJECT, { sources: allReady }, 'k1');
    expect(created).toMatchObject({ status: 'pending', revision_number: 2, based_on_revision_id: null });
    expect(await cubicacion.createRevision(PROJECT, { sources: allReady }, 'k1')).toMatchObject({ id: created.id });
    await expect(cubicacion.createRevision(PROJECT, { sources: allReady }, 'k2')).rejects.toMatchObject({ status: 409, code: 'cubicacion_busy' });

    expect((await cubicacion.getRevision(PROJECT, created.id)).status).toBe('running');
    expect((await cubicacion.getRevision(PROJECT, created.id)).status).toBe('running');
    expect((await cubicacion.getRevision(PROJECT, created.id)).status).toBe('completed');
  });

  it('refuses a source that is not ready, two item lists and a repeated source', async () => {
    const { cubicacion } = createMockClient({ seed: true });
    const processing = MOCK_SOURCES.find((source) => source.status === 'processing')!;
    for (const sources of [
      [{ version_id: processing.version_id, role: 'drawing' }],
      [allReady[0], { ...allReady[0], version_id: 'example-source-1-v1' }],
      [allReady[2], allReady[2]],
    ] as CreateRevisionInput['sources'][]) {
      await expect(cubicacion.createRevision(PROJECT, { sources }, crypto.randomUUID())).rejects.toMatchObject({ code: 'validation_error' });
    }
  });

  it('fails with the code it is given', async () => {
    const api = createMockCubicacion(createMockClient(), { fail: () => ({ code: 'runner_error', message: 'boom' }) });
    const created = await api.createRevision(PROJECT, { sources: allReady }, 'k');
    expect(await settle(api, created.id)).toMatchObject({ status: 'failed', result: null, error: { code: 'runner_error' } });
  });

  it('HU-21: corrects 1.2 from 164 to 166 ml and the child keeps it estimated, with the outcome applied', async () => {
    const { cubicacion } = createMockClient({ seed: true });
    const feedback = await cubicacion.createFeedback(
      PROJECT,
      SEEDED_REVISION_ID,
      { target: { type: 'item', id: '1.2' }, action: 'edit_quantity', corrected_quantity: 166, corrected_unit: 'ml', rationale: 'Predio de 35 × 48 m' },
      'fb-1',
    );
    expect(await cubicacion.listFeedback(PROJECT, SEEDED_REVISION_ID)).toEqual([feedback]);

    const parent = await cubicacion.getRevision(PROJECT, SEEDED_REVISION_ID);
    const child = await cubicacion.createRevision(PROJECT, { sources: parent.input!.sources, based_on_revision_id: SEEDED_REVISION_ID, feedback_ids: [feedback.id] }, 'k');
    expect(child.based_on_revision_id).toBe(SEEDED_REVISION_ID);
    const done = await settle(cubicacion, child.id);
    if (done.status !== 'completed') throw new Error('not completed');
    expect(done.result.items.find((item) => item.id === '1.2')).toMatchObject({ quantity: 166, unit: 'ml', status: 'estimated', formula: '2*(35+48)' });
    expect(done.result.feedback_outcomes).toEqual([expect.objectContaining({ feedback_id: feedback.id, item_id: '1.2', status: 'applied' })]);
    // The parent stays as it was.
    const again = await cubicacion.getRevision(PROJECT, SEEDED_REVISION_ID);
    if (again.status !== 'completed') throw new Error('not completed');
    expect(again.result.items.find((item) => item.id === '1.2')?.quantity).toBe(164);
  });

  it('asks for quantity, unit and rationale on a quantity correction', async () => {
    const { cubicacion } = createMockClient({ seed: true });
    await expect(
      cubicacion.createFeedback(PROJECT, SEEDED_REVISION_ID, { target: { type: 'item', id: '1.2' }, action: 'edit_quantity', corrected_quantity: 166, corrected_unit: 'ml', rationale: ' ' }, 'k'),
    ).rejects.toMatchObject({ code: 'validation_error' });
  });

  describe('edition by hand (HU-22)', () => {
    const LUMINARIAS = '5eed0000-0000-4000-8000-000000000303';
    const PAGE = MOCK_SEED.pageIds[0];

    async function edited() {
      const client = createMockClient({ seed: true });
      const manualBefore = await client.listConditions(PROJECT);
      const draft = await client.cubicacion.editRevision(PROJECT, SEEDED_REVISION_ID, 'edit-1');
      return { client, draft, manualBefore, scope: { cubicacionRevisionId: draft.id } };
    }

    it('creates a manual draft child with a copy of the partidas, idempotent by key, that only the scoped routes see', async () => {
      const { client, draft, manualBefore, scope } = await edited();
      expect(draft).toMatchObject({ origin: 'manual', status: 'draft', revision_number: 2, based_on_revision_id: SEEDED_REVISION_ID });
      expect(await client.cubicacion.editRevision(PROJECT, SEEDED_REVISION_ID, 'edit-1')).toMatchObject({ id: draft.id });
      expect(await client.cubicacion.getRevision(PROJECT, draft.id)).toMatchObject({ status: 'draft', result: null, input: null });

      const copies = await client.listConditions(PROJECT, scope);
      expect(copies.map((c) => c.name)).toContain('Luminarias');
      expect(copies.some((copy) => manualBefore.some((c) => c.id === copy.id))).toBe(false);
      // The manual takeoff does not change: same partidas, and no shape of the copies on its sheets.
      expect(await client.listConditions(PROJECT)).toEqual(manualBefore);
      const manualShapes = (await client.getTakeoff(PAGE)).shapes;
      expect(manualShapes.every((shape) => manualBefore.some((c) => c.id === shape.condition_id))).toBe(true);
      expect((await client.getTakeoff(PAGE, scope)).shapes.every((shape) => copies.some((c) => c.id === shape.condition_id))).toBe(true);
      // A partida of the other scope answers 404, and a shape on it is invalid.
      await expect(client.updateCondition(LUMINARIAS, { name: 'X' }, scope)).rejects.toMatchObject({ status: 404 });
      await expect(client.updateCondition(copies[0].id, { name: 'X' })).rejects.toMatchObject({ status: 404 });
      await expect(
        client.shapesBatch(PAGE, { upserts: [{ id: crypto.randomUUID(), page_id: PAGE, condition_id: LUMINARIAS, type: 'countItem', points: [{ x: 0.5, y: 0.5 }], meta: {}, z_index: 0 }], deletes: [] }, scope),
      ).rejects.toMatchObject({ code: 'invalid_shape' });
      // A revision of another project is 404; the seeded completed revision is not a draft.
      await expect(client.listConditions(PROJECT, { cubicacionRevisionId: 'nope' })).rejects.toMatchObject({ status: 404 });
      await expect(client.listConditions(PROJECT, { cubicacionRevisionId: SEEDED_REVISION_ID })).rejects.toMatchObject({ status: 409, code: 'revision_not_draft' });
    });

    it('closes with the new count of a measured partida and the 166 ml of 1.2 by hand; the parent stays as it was', async () => {
      const { client, draft, scope } = await edited();
      const copy = (await client.listConditions(PROJECT, scope)).find((c) => c.name === 'Luminarias')!;
      await client.shapesBatch(PAGE, { upserts: [{ id: crypto.randomUUID(), page_id: PAGE, condition_id: copy.id, type: 'countItem', points: [{ x: 0.5, y: 0.5 }], meta: {}, z_index: 0 }], deletes: [] }, scope);
      const fb = await client.cubicacion.createFeedback(PROJECT, draft.id, { target: { type: 'item', id: '1.2' }, action: 'edit_quantity', corrected_quantity: 166, corrected_unit: 'ml', rationale: 'Predio de 35 × 48 m' }, 'fb-1');
      // The measured partida is changed in the plan: a quantity by hand on it is left to review.
      const onMeasured = await client.cubicacion.createFeedback(PROJECT, draft.id, { target: { type: 'item', id: '7.1' }, action: 'edit_quantity', corrected_quantity: 9, corrected_unit: 'un', rationale: 'x' }, 'fb-2');

      const closed = await client.cubicacion.closeRevision(PROJECT, draft.id);
      if (closed.status !== 'completed') throw new Error('not completed');
      expect(closed.result.items.find((item) => item.id === '1.2')).toMatchObject({ quantity: 166, unit: 'ml', status: 'estimated' });
      expect(closed.result.items.find((item) => item.id === '7.1')).toMatchObject({ quantity: 3, unit: 'un', status: 'measured' });
      expect(closed.result.feedback_outcomes).toEqual([
        expect.objectContaining({ feedback_id: fb.id, status: 'applied', item_id: '1.2' }),
        expect.objectContaining({ feedback_id: onMeasured.id, status: 'needs_review', item_id: '7.1' }),
      ]);
      expect(closed.result.diagnostics?.edicion_manual).toEqual(['7.1']);

      const parent = await client.cubicacion.getRevision(PROJECT, SEEDED_REVISION_ID);
      if (parent.status !== 'completed') throw new Error('not completed');
      expect(parent.result.items.find((item) => item.id === '1.2')?.quantity).toBe(164);
      expect(parent.result.items.find((item) => item.id === '7.1')?.quantity).toBe(2);

      await expect(client.cubicacion.closeRevision(PROJECT, draft.id)).rejects.toMatchObject({ status: 409, code: 'revision_not_draft' });
      await expect(client.listConditions(PROJECT, scope)).rejects.toMatchObject({ status: 409, code: 'revision_not_draft' });
    });

    it('calibrates a sheet inside the draft without touching the sheet scale or the manual takeoff (D9)', async () => {
      const { client, draft, scope } = await edited();
      const manualPage = await client.getPage(PAGE);
      const manualTakeoff = await client.getTakeoff(PAGE);
      const value = (manualPage.scale?.value ?? 0.125) * 2;

      const response = await client.setPageScale(PAGE, { value, custom_value: null, source: 'calibrated' }, scope);
      expect(response.page.scale).toMatchObject({ value });
      const copies = new Set((await client.listConditions(PROJECT, scope)).map((c) => c.id));
      expect(response.measurements.every((m) => copies.has(m.condition_id))).toBe(true);
      expect((await client.getPage(PAGE, scope)).scale).toMatchObject({ value });
      expect((await client.getTakeoff(PAGE, scope)).page.scale).toMatchObject({ value });
      expect((await client.listPages(PROJECT, scope)).find((p) => p.id === PAGE)?.scale).toMatchObject({ value });

      // The sheet and the manual takeoff are as they were.
      expect(await client.getPage(PAGE)).toEqual(manualPage);
      expect(await client.getTakeoff(PAGE)).toEqual(manualTakeoff);

      // A child of the closed draft inherits its scale; clearing it goes back to the sheet's.
      await client.cubicacion.closeRevision(PROJECT, draft.id);
      await expect(client.setPageScale(PAGE, { value, custom_value: null, source: 'calibrated' }, scope)).rejects.toMatchObject({ status: 409, code: 'revision_not_draft' });
      const child = await client.cubicacion.editRevision(PROJECT, draft.id, 'edit-child');
      const childScope = { cubicacionRevisionId: child.id };
      expect((await client.getPage(PAGE, childScope)).scale).toMatchObject({ value });
      await client.clearPageScale(PAGE, childScope);
      expect((await client.getPage(PAGE, childScope)).scale).toEqual(manualPage.scale);
      expect(await client.getPage(PAGE)).toEqual(manualPage);
    });

    it('refuses to edit what is not completed and a key used for another revision', async () => {
      const { client, draft } = await edited();
      await expect(client.cubicacion.editRevision(PROJECT, draft.id, 'edit-2')).rejects.toMatchObject({ status: 409, code: 'revision_not_completed' });
      const created = await client.cubicacion.createRevision(PROJECT, { sources: allReady }, 'create-1');
      await expect(client.cubicacion.editRevision(PROJECT, SEEDED_REVISION_ID, 'create-1')).rejects.toMatchObject({ status: 409, code: 'idempotency_conflict' });
      expect(created.status).toBe('pending');
    });
  });
});
