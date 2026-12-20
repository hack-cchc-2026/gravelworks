// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { AssistantEvent, AssistantMessageInput } from './assistant';
import { isTerminalEvent } from './assistant';
import type { ApiClient } from './client';
import { createMockClient, MOCK_SEED } from './mock';

async function setup() {
  const api = createMockClient({ seed: true });
  const project = await api.getProject(MOCK_SEED.projectId);
  const [page] = await api.listPages(project.id);
  return { api, projectId: project.id, pageId: page.id };
}

/** Sends a message and collects its events until the stream closes. */
async function say(api: ApiClient, projectId: string, input: AssistantMessageInput, onEvent?: (e: AssistantEvent) => void) {
  const events: AssistantEvent[] = [];
  await api.assistant.sendMessage(projectId, input, (event) => {
    events.push(event);
    onEvent?.(event);
  });
  return events;
}

const types = (events: AssistantEvent[]) => events.map((e) => e.type);

let counter = 0;
const id = () => `m${(counter += 1)}`;

/** Asks for a change and returns the pending card. */
async function propose(api: ApiClient, projectId: string, pageId: string) {
  const events = await say(api, projectId, { message_id: id(), content: 'Cubica los muros', current_page_id: pageId });
  const requested = events.find((e) => e.type === 'agent.confirmation.requested');
  if (requested?.type !== 'agent.confirmation.requested') throw new Error('no confirmation');
  return { events, card: requested.data };
}

const decide = (api: ApiClient, projectId: string, pageId: string, confirmationId: string, decision: 'confirm' | 'cancel') =>
  say(api, projectId, {
    message_id: id(),
    content: decision === 'confirm' ? 'Aplicar' : 'Cancelar',
    current_page_id: pageId,
    confirmation_decision: { confirmation_id: confirmationId, decision },
  });

describe('mock assistant', () => {
  it('answers a question with streamed text and no confirmation', async () => {
    const { api, projectId, pageId } = await setup();
    const events = await say(api, projectId, { message_id: id(), content: '¿Qué puedes hacer?', current_page_id: pageId });
    const names = types(events);
    expect(names[0]).toBe('run.started');
    expect(names.at(-1)).toBe('operation.completed');
    expect(names.filter((n) => n === 'agent.text.delta').length).toBeGreaterThanOrEqual(3);
    expect(names).toContain('agent.usage');
    expect(names).not.toContain('agent.confirmation.requested');
    expect(events.map((e) => e.sequence)).toEqual([...events.map((e) => e.sequence)].sort((a, b) => a - b));
    expect(events.filter(isTerminalEvent)).toHaveLength(1);
  });

  it('asks to open a sheet when none is open', async () => {
    const { api, projectId } = await setup();
    const events = await say(api, projectId, { message_id: id(), content: 'Cubica los muros', current_page_id: null });
    expect(types(events)).not.toContain('agent.confirmation.requested');
    const text = events.map((e) => (e.type === 'agent.text.delta' ? e.data.text : '')).join('');
    expect(text).toContain('abras una hoja');
  });

  it('proposes first and writes nothing until the card is confirmed', async () => {
    const { api, projectId, pageId } = await setup();
    const before = await api.getTakeoff(pageId);
    const conditionsBefore = await api.listConditions(projectId);

    const { events, card } = await propose(api, projectId, pageId);

    expect(types(events).at(-1)).toBe('operation.completed');
    expect(card).toMatchObject({ label: 'Aplicar cambios', confirm_label: 'Aplicar', reversible: true });
    expect(card.title).toContain('A-101 Planta general');
    expect(card.affected).toEqual([
      { kind: 'condition', count: 2 },
      { kind: 'measurement', count: 5 },
    ]);
    expect((await api.getTakeoff(pageId)).shapes).toHaveLength(before.shapes.length);
    expect(await api.listConditions(projectId)).toHaveLength(conditionsBefore.length);
    const history = await api.assistant.getHistory(projectId);
    expect(history.messages.map((m) => m.role)).toEqual(['user', 'assistant', 'confirmation']);
    expect(history.messages[2].payload).toMatchObject({ confirmation_id: card.confirmation_id, status: 'pending' });
  });

  it('confirms: writes the shapes and conditions, sends the receipt, then undo removes them', async () => {
    const { api, projectId, pageId } = await setup();
    const shapesBefore = (await api.getTakeoff(pageId)).shapes.length;
    const conditionsBefore = await api.listConditions(projectId);
    const { card } = await propose(api, projectId, pageId);

    const events = await decide(api, projectId, pageId, card.confirmation_id, 'confirm');

    const names = types(events);
    expect(names).toContain('agent.confirmation.resolved');
    expect(names.indexOf('agent.receipt')).toBeLessThan(names.indexOf('operation.completed'));
    const receipt = events.find((e) => e.type === 'agent.receipt');
    if (receipt?.type !== 'agent.receipt') throw new Error('no receipt');
    expect(receipt.data).toMatchObject({ created: { conditions: 2, shapes: 5 }, pages: [pageId], undoable: true });
    expect((await api.getTakeoff(pageId)).shapes).toHaveLength(shapesBefore + 5);
    const conditions = await api.listConditions(projectId);
    expect(conditions).toHaveLength(conditionsBefore.length + 2);
    expect(conditions.find((c) => c.name === 'Muros interiores')).toMatchObject({ kind: 'linear', quantities: [{ type: 'lineLength', uom: 'LM' }] });
    expect(conditions.find((c) => c.name === 'Tomacorrientes')?.kind).toBe('count');

    const undone = await api.assistant.undoTurn(receipt.data.turn_id);

    expect(undone.status).toBe('completed');
    expect(undone.outcomes[0]).toMatchObject({ page_id: pageId });
    expect(undone.outcomes[0].removed).toHaveLength(5);
    expect((await api.getTakeoff(pageId)).shapes).toHaveLength(shapesBefore);
    expect(await api.listConditions(projectId)).toHaveLength(conditionsBefore.length);
    const history = await api.assistant.getHistory(projectId);
    const receiptMessage = history.messages.find((m) => m.role === 'receipt');
    expect(receiptMessage?.payload.undo_result).toMatchObject({ status: 'completed' });
    expect(history.messages.find((m) => m.role === 'confirmation')?.payload.status).toBe('confirmed');

    await expect(api.assistant.undoTurn(receipt.data.turn_id)).rejects.toMatchObject({ status: 409, code: 'UNDO_ATTEMPTED' });
  });

  it('reuses a condition that already exists and keeps it when undoing', async () => {
    const { api, projectId, pageId } = await setup();
    const existing = await api.createCondition(projectId, { name: 'muros interiores', kind: 'linear' });
    const shapesBefore = (await api.getTakeoff(pageId)).shapes.length;
    const { card } = await propose(api, projectId, pageId);
    const events = await decide(api, projectId, pageId, card.confirmation_id, 'confirm');
    const receipt = events.find((e) => e.type === 'agent.receipt');
    if (receipt?.type !== 'agent.receipt') throw new Error('no receipt');
    expect(receipt.data.created.conditions).toBe(1);

    await api.assistant.undoTurn(receipt.data.turn_id);

    const conditions = await api.listConditions(projectId);
    expect(conditions.some((c) => c.id === existing.id)).toBe(true);
    expect(conditions.some((c) => c.name === 'Tomacorrientes')).toBe(false);
    expect((await api.getTakeoff(pageId)).shapes).toHaveLength(shapesBefore);
  });

  it('cancel writes nothing and a decided card cannot be decided again', async () => {
    const { api, projectId, pageId } = await setup();
    const shapesBefore = (await api.getTakeoff(pageId)).shapes.length;
    const conditionsBefore = (await api.listConditions(projectId)).length;
    const { card } = await propose(api, projectId, pageId);

    const events = await decide(api, projectId, pageId, card.confirmation_id, 'cancel');

    expect(events.find((e) => e.type === 'agent.confirmation.resolved')?.data).toMatchObject({ status: 'cancelled' });
    expect(types(events)).not.toContain('agent.receipt');
    expect((await api.getTakeoff(pageId)).shapes).toHaveLength(shapesBefore);
    expect(await api.listConditions(projectId)).toHaveLength(conditionsBefore);
    await expect(decide(api, projectId, pageId, card.confirmation_id, 'confirm')).rejects.toMatchObject({ status: 409, code: 'not_pending' });
    expect((await api.assistant.getHistory(projectId)).messages.find((m) => m.role === 'confirmation')?.payload.status).toBe('cancelled');
  });

  it('a new message expires the pending card', async () => {
    const { api, projectId, pageId } = await setup();
    const { card } = await propose(api, projectId, pageId);

    const events = await say(api, projectId, { message_id: id(), content: '¿Y esto?', current_page_id: pageId });

    expect(events.find((e) => e.type === 'agent.confirmation.resolved')?.data).toMatchObject({
      confirmation_id: card.confirmation_id,
      status: 'expired',
    });
    await expect(decide(api, projectId, pageId, card.confirmation_id, 'confirm')).rejects.toMatchObject({ code: 'not_pending' });
  });

  it('rejects a second message while one is running, and the first one still completes', async () => {
    const { api, projectId, pageId } = await setup();
    let busy: unknown;
    const events = await say(api, projectId, { message_id: id(), content: '¿Hola?', current_page_id: pageId }, (event) => {
      if (event.type === 'run.started') {
        busy = api.assistant.sendMessage(projectId, { message_id: id(), content: 'otro' }, () => {}).catch((e: unknown) => e);
      }
    });
    await expect(busy).resolves.toMatchObject({ status: 409, code: 'project_busy', details: { kind: 'message' } });
    expect(types(events).at(-1)).toBe('operation.completed');
  });

  it('stop cancels the turn and nothing is written afterwards', async () => {
    const { api, projectId, pageId } = await setup();
    const { card } = await propose(api, projectId, pageId);
    const shapesBefore = (await api.getTakeoff(pageId)).shapes.length;
    const conditionsBefore = (await api.listConditions(projectId)).length;
    const messageId = id();
    let stopped: Promise<{ status: string }> | undefined;

    const events = await say(
      api,
      projectId,
      { message_id: messageId, content: 'Aplicar', current_page_id: pageId, confirmation_decision: { confirmation_id: card.confirmation_id, decision: 'confirm' } },
      (event) => {
        if (event.type === 'run.started') stopped = api.assistant.stop(projectId, messageId);
      },
    );

    await expect(stopped).resolves.toEqual({ status: 'cancelled' });
    expect(types(events).at(-1)).toBe('operation.cancelled');
    expect(types(events)).not.toContain('agent.receipt');
    // Give any leftover work of the turn the chance to run before checking.
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect((await api.getTakeoff(pageId)).shapes).toHaveLength(shapesBefore);
    expect(await api.listConditions(projectId)).toHaveLength(conditionsBefore);
    expect((await api.assistant.getHistory(projectId)).operations.at(-1)).toMatchObject({ message_id: messageId, status: 'cancelled' });
    // The project is free again.
    await expect(say(api, projectId, { message_id: id(), content: '¿Sigues ahí?' })).resolves.toBeTruthy();
  });

  it('only the latest turn with a receipt can be undone', async () => {
    const { api, projectId, pageId } = await setup();
    const first = await propose(api, projectId, pageId);
    const firstEvents = await decide(api, projectId, pageId, first.card.confirmation_id, 'confirm');
    const second = await propose(api, projectId, pageId);
    const secondEvents = await decide(api, projectId, pageId, second.card.confirmation_id, 'confirm');
    const turnOf = (events: AssistantEvent[]) => {
      const receipt = events.find((e) => e.type === 'agent.receipt');
      if (receipt?.type !== 'agent.receipt') throw new Error('no receipt');
      return receipt.data.turn_id;
    };

    await expect(api.assistant.undoTurn(turnOf(firstEvents))).rejects.toMatchObject({ status: 409, code: 'UNDO_NOT_LATEST' });
    await expect(api.assistant.undoTurn(turnOf(secondEvents))).resolves.toMatchObject({ status: 'completed' });
  });

  it('refuses to undo if someone drew on a condition the turn created', async () => {
    const { api, projectId, pageId } = await setup();
    const { card } = await propose(api, projectId, pageId);
    const events = await decide(api, projectId, pageId, card.confirmation_id, 'confirm');
    const receipt = events.find((e) => e.type === 'agent.receipt');
    if (receipt?.type !== 'agent.receipt') throw new Error('no receipt');
    const [created] = (await api.listConditions(projectId)).filter((c) => c.name === 'Tomacorrientes');
    await api.shapesBatch(pageId, {
      upserts: [{ id: crypto.randomUUID(), page_id: pageId, condition_id: created.id, type: 'countItem', points: [{ x: 0.5, y: 0.5 }], meta: {}, z_index: 0 }],
      deletes: [],
    });

    await expect(api.assistant.undoTurn(receipt.data.turn_id)).rejects.toMatchObject({ status: 409, code: 'UNDO_CHANGED' });
    expect((await api.getTakeoff(pageId)).shapes.length).toBeGreaterThan(5);
  });

  it('replays the same message without running it twice, and rejects a different body', async () => {
    const { api, projectId, pageId } = await setup();
    const input = { message_id: 'same', content: '¿Hola?', current_page_id: pageId };
    const first = await say(api, projectId, input);
    const second = await say(api, projectId, input);
    expect(second.map((e) => e.sequence)).toEqual(first.map((e) => e.sequence));
    expect((await api.assistant.getHistory(projectId)).messages.filter((m) => m.role === 'user')).toHaveLength(1);
    await expect(say(api, projectId, { ...input, content: 'distinto' })).rejects.toMatchObject({ status: 409, code: 'message_conflict' });
  });

  it('resumes a stream after a given sequence', async () => {
    const { api, projectId, pageId } = await setup();
    const input = { message_id: 'resumable', content: '¿Hola?', current_page_id: pageId };
    const all = await say(api, projectId, input);
    const rest: AssistantEvent[] = [];
    await api.assistant.resumeStream(projectId, 'resumable', all[2].sequence, (e) => rest.push(e));
    expect(rest.map((e) => e.sequence)).toEqual(all.slice(3).map((e) => e.sequence));
  });

  it('reports spend that grows per turn, and reset opens an empty conversation', async () => {
    const { api, projectId, pageId } = await setup();
    const empty = await api.assistant.getHistory(projectId);
    expect(empty.messages).toEqual([]);
    await say(api, projectId, { message_id: id(), content: '¿Hola?', current_page_id: pageId });
    const used = await api.assistant.getHistory(projectId);
    expect(used.conversation.spent_usd).toBeGreaterThan(0);
    expect(used.conversation.cap_usd).toBe(10);
    expect(used.operations).toHaveLength(1);

    await api.assistant.reset(projectId);

    const fresh = await api.assistant.getHistory(projectId);
    expect(fresh.messages).toEqual([]);
    expect(fresh.operations).toEqual([]);
    expect(fresh.conversation.id).not.toBe(used.conversation.id);
    expect(fresh.conversation.spent_usd).toBe(0);
  });
});
