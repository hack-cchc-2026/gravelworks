import { describe, expect, it } from 'vitest';
import { SEEDED_REVISION_ID } from './cubicacionMock';
import { createMockClient, MOCK_SEED } from './mock';

const PROJECT = MOCK_SEED.projectId;

describe('mock copiloto of the project', () => {
  it('runs «volver a presupuestar»: adopt → approve and include → update the budget, each confirmed by the server', async () => {
    const api = createMockClient({ seed: true }).copilotoProyecto;
    const first = await api.send(PROJECT, { message_id: 'm1', content: 'Volver a presupuestar', via: 'texto', context: { view: 'propuesta' } });
    expect(first.context).toEqual({ view: 'propuesta', revision_id: null });
    const adopt = first.proposals[0];
    expect(adopt).toMatchObject({ kind: 'estudio_adoptar', confirm_via: 'server', status: 'pending', target: { type: 'publication_entry' } });
    expect(adopt.changes[0]).toEqual({ label: 'Cantidad', before: '164 ml', after: '166 ml' });

    const done = await api.confirm(PROJECT, adopt.proposal_id, { reviewer: 'Ana' });
    expect(done).toMatchObject({ status: 'confirmed', confirmed_by: 'Ana' });
    expect(done.confirmed_at).not.toBeNull();
    // Idempotent: the same answer, whatever the name.
    expect(await api.confirm(PROJECT, adopt.proposal_id, { reviewer: 'Otra' })).toMatchObject({ confirmed_by: 'Ana' });

    const decision = (await api.send(PROJECT, { message_id: 'm2', content: 'Aprobar e incluir la 1.2', via: 'afinar', context: { view: 'estudio' } })).proposals[0];
    expect(decision).toMatchObject({ kind: 'estudio_decision', target: { type: 'study_item' } });

    const update = (await api.send(PROJECT, { message_id: 'm3', content: 'Actualizar el presupuesto', via: 'afinar', context: { view: 'propuesta' } })).proposals[0];
    expect(update).toMatchObject({ kind: 'presupuesto_actualizar', budget_preview: { currency: 'CLP', blockers_after: [] } });
    expect(update.changes.at(-1)?.label).toBe('Total');
  });

  it('answers a cubicación turn with the 012 copiloto: browser proposals without target or changes', async () => {
    const client = createMockClient({ seed: true });
    const turn = await client.copilotoProyecto.send(PROJECT, { message_id: 'm1', content: 'El 1.2 son 166 ml', via: 'texto', context: { view: 'cubicacion', revision_id: SEEDED_REVISION_ID } });
    expect(turn.context).toEqual({ view: 'cubicacion', revision_id: SEEDED_REVISION_ID });
    const [proposal] = turn.proposals;
    expect(proposal).toMatchObject({ kind: 'feedback', confirm_via: 'browser', target: null, changes: [], feedback: { corrected_quantity: 166 } });
    await expect(client.copilotoProyecto.confirm(PROJECT, proposal.proposal_id, { reviewer: 'Ana' })).rejects.toMatchObject({ code: 'proposal_not_pending', details: { reason: 'confirm_via_browser' } });

    const saved = await client.cubicacion.createFeedback(PROJECT, SEEDED_REVISION_ID, proposal.feedback!, proposal.proposal_id);
    expect((await client.copilotoProyecto.history(PROJECT)).turns[0].proposals[0]).toMatchObject({ status: 'confirmed', result_id: saved.id });
  });

  it('refuses a cubicación context without a revision, and a dismissed proposal cannot be confirmed', async () => {
    const api = createMockClient({ seed: true }).copilotoProyecto;
    await expect(api.send(PROJECT, { message_id: 'm1', content: 'hola', via: 'texto', context: { view: 'cubicacion' } })).rejects.toMatchObject({ status: 422 });
    const turn = await api.send(PROJECT, { message_id: 'm2', content: 'Volver a presupuestar', via: 'texto', context: { view: 'estudio' } });
    await api.dismiss(PROJECT, turn.proposals[0].proposal_id);
    await expect(api.confirm(PROJECT, turn.proposals[0].proposal_id, { reviewer: 'Ana' })).rejects.toMatchObject({ code: 'proposal_not_pending', details: { reason: 'dismissed' } });
  });

  it('is idempotent by message id, context included', async () => {
    const api = createMockClient({ seed: true }).copilotoProyecto;
    await api.send(PROJECT, { message_id: 'm1', content: 'hola', via: 'texto', context: { view: 'estudio' } });
    await expect(api.send(PROJECT, { message_id: 'm1', content: 'hola', via: 'texto', context: { view: 'propuesta' } })).rejects.toMatchObject({ code: 'message_conflict' });
    const before = await api.history(PROJECT);
    expect((await api.reset(PROJECT)).conversation_id).not.toBe(before.conversation_id);
    expect((await api.history(PROJECT)).turns).toEqual([]);
  });
});
