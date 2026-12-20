import { describe, expect, it } from 'vitest';
import { SEEDED_REVISION_ID } from './cubicacionMock';
import { createMockClient, MOCK_SEED } from './mock';

const PROJECT = MOCK_SEED.projectId;
const REV = SEEDED_REVISION_ID;

describe('mock copiloto', () => {
  it('summarises the seeded revision with its counts and offers questions', async () => {
    const api = createMockClient({ seed: true });
    const turn = await api.copiloto.send(PROJECT, REV, { message_id: 'm1', content: '¿Cómo va?' });
    expect(turn.status).toBe('completed');
    expect(turn.text).toMatch(/17 medidas/);
    expect(turn.afinar?.opciones).toContain('¿De dónde sale el 1.2?');
    expect((await api.copiloto.history(PROJECT, REV)).turns).toHaveLength(1);
  });

  it('explains 1.2 with its evidence links', async () => {
    const api = createMockClient({ seed: true });
    const turn = await api.copiloto.send(PROJECT, REV, { message_id: 'm1', content: '¿De dónde sale el 1.2?' });
    expect(turn.text).toMatch(/2\*\(40\+1680\/40\)/);
    expect(turn.evidence_links.map((link) => link.evidence_id)).toEqual(['evidence-1.2-1', 'evidence-1.2-2', 'evidence-1.2-3']);
  });

  it('proposes edit_quantity 166 ml for 1.2, and reads it confirmed once the browser saves it with the proposal id as key', async () => {
    const api = createMockClient({ seed: true });
    const turn = await api.copiloto.send(PROJECT, REV, { message_id: 'm1', content: 'El 1.2 son 166 ml' });
    const [proposal] = turn.proposals;
    expect(proposal).toMatchObject({ kind: 'feedback', status: 'pending', feedback: { action: 'edit_quantity', corrected_quantity: 166, corrected_unit: 'ml', target: { id: '1.2' } } });
    const saved = await api.cubicacion.createFeedback(PROJECT, REV, proposal.feedback!, proposal.proposal_id);
    const [after] = (await api.copiloto.history(PROJECT, REV)).turns[0].proposals;
    expect(after).toMatchObject({ status: 'confirmed', result_id: saved.id });

    const refine = await api.copiloto.send(PROJECT, REV, { message_id: 'm2', content: 'Refina' });
    expect(refine.proposals[0]).toMatchObject({ kind: 'refine', refine: { based_on_revision_id: REV, feedback_ids: [saved.id], scope: 'Mantener el alcance del itemizado.' } });
    expect(refine.proposals[0].refine?.sources?.length).toBeGreaterThan(0);
  });

  it('expires an undecided proposal when a newer one of the same kind replaces it', async () => {
    const api = createMockClient({ seed: true });
    await api.copiloto.send(PROJECT, REV, { message_id: 'm1', content: 'El 1.2 son 166 ml' });
    await api.copiloto.send(PROJECT, REV, { message_id: 'm2', content: 'No, el 1.2 son 166 ml justos' });
    const statuses = (await api.copiloto.history(PROJECT, REV)).turns.map((turn) => turn.proposals[0].status);
    expect(statuses).toEqual(['expired', 'pending']);
  });

  it('never derives a quantity, and declines what is outside the revision', async () => {
    const api = createMockClient({ seed: true });
    expect((await api.copiloto.send(PROJECT, REV, { message_id: 'm1', content: 'Súmale un 10 % al 1.2' })).proposals).toEqual([]);
    expect((await api.copiloto.send(PROJECT, REV, { message_id: 'm2', content: 'Busca el precio del hormigón en internet' })).text).toMatch(/No busco en internet/);
  });

  it('is idempotent by message id, 409 message_conflict on another body; dismiss and reset', async () => {
    const api = createMockClient({ seed: true });
    const first = await api.copiloto.send(PROJECT, REV, { message_id: 'm1', content: 'El 1.2 son 166 ml' });
    const again = await api.copiloto.send(PROJECT, REV, { message_id: 'm1', content: 'El 1.2 son 166 ml' });
    expect(again.proposals[0].proposal_id).toBe(first.proposals[0].proposal_id);
    await expect(api.copiloto.send(PROJECT, REV, { message_id: 'm1', content: 'otra cosa' })).rejects.toMatchObject({ status: 409, code: 'message_conflict' });

    expect(await api.copiloto.dismiss(PROJECT, REV, first.proposals[0].proposal_id)).toMatchObject({ status: 'dismissed' });
    const before = await api.copiloto.history(PROJECT, REV);
    const reset = await api.copiloto.reset(PROJECT, REV);
    expect(reset.conversation_id).not.toBe(before.conversation_id);
    expect((await api.copiloto.history(PROJECT, REV)).turns).toEqual([]);
  });
});
