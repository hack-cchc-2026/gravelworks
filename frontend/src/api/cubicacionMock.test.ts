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
    const api = createMockCubicacion(createMockClient(), { fail: () => ({ code: 'worker_failed', message: 'boom' }) });
    const created = await api.createRevision(PROJECT, { sources: allReady }, 'k');
    expect(await settle(api, created.id)).toMatchObject({ status: 'failed', result: null, error: { code: 'worker_failed' } });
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
    const child = await cubicacion.createRevision(PROJECT, { sources: parent.input.sources, based_on_revision_id: SEEDED_REVISION_ID, feedback_ids: [feedback.id] }, 'k');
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
});
