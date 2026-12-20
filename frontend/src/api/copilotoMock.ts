import type { CopilotoApi, CopilotoEvidenceLink, CopilotoHistory, CopilotoProposal, CopilotoRefineInput, CopilotoTurn } from './copiloto';
import type { CubicacionApi, CubicacionItem, CubicacionRevisionDocument, Revision } from './cubicacion';
import { ApiError } from './errors';

export type MockCopilotoOptions = {
  delayMs?: number;
  uuid?: () => string;
  now?: () => Date;
};

/** What one simulated turn costs, and the cap of a conversation (spec 012 R10). */
const TURN_COST_USD = 0.004;
const CAP_USD = 1;

type Conversation = {
  id: string;
  turns: CopilotoTurn[];
  /** Request of each message id, to answer a retry with the stored turn (or 409 on another body). */
  bodies: Map<string, string>;
  dismissed: Set<string>;
  spent: number;
};

type Reply = Pick<CopilotoTurn, 'text' | 'proposals' | 'afinar' | 'evidence_links'>;

/** Lowercase without accents, so «Cómo» and «como» read the same. */
const normalize = (text: string) => text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

const amount = (value: number) => value.toLocaleString('es-CL', { maximumFractionDigits: 2 });
const quantityText = (item: CubicacionItem) => (item.quantity === null ? 'no medida (pendiente)' : `${amount(item.quantity)} ${item.unit ?? ''}`.trim());
const STATUS_TEXT = { measured: 'medida', calculated: 'calculada', estimated: 'estimada', partial: 'parcial', pending: 'pendiente' } as const;

/**
 * The copiloto in memory: scripted answers over the revision of the simulated cubicación, so the panel can be tried
 * without a backend. It reads the real revision (counts, item 1.2, its evidence) and proposes like the server would;
 * it never writes. The cubicación it returns records the idempotency key of what the browser creates, so a proposal
 * reads as confirmed once its feedback or revision exists, as the server derives it.
 */
export function createMockCopiloto(
  cubicacion: CubicacionApi,
  options: MockCopilotoOptions = {},
): { copiloto: CopilotoApi; cubicacion: CubicacionApi; createdWith: (key: string) => string | undefined } {
  const delayMs = options.delayMs ?? 0;
  const uuid = options.uuid ?? (() => crypto.randomUUID());
  const now = options.now ?? (() => new Date());
  const conversations = new Map<string, Conversation>();
  /** Idempotency key → id of what it created. */
  const created = new Map<string, string>();

  const respond = async <T>(value: () => T | Promise<T>): Promise<T> => {
    if (delayMs > 0) await new Promise((resolve) => setTimeout(resolve, delayMs));
    else await Promise.resolve();
    return structuredClone(await value());
  };

  function conversation(projectId: string, revisionId: string): Conversation {
    const key = `${projectId}/${revisionId}`;
    let found = conversations.get(key);
    if (!found) {
      found = { id: uuid(), turns: [], bodies: new Map(), dismissed: new Set(), spent: 0 };
      conversations.set(key, found);
    }
    return found;
  }

  function derive(conv: Conversation, proposal: CopilotoProposal): CopilotoProposal {
    const result = created.get(proposal.proposal_id);
    if (result) return { ...proposal, status: 'confirmed', result_id: result };
    if (conv.dismissed.has(proposal.proposal_id)) return { ...proposal, status: 'dismissed', result_id: null };
    // A newer proposal of the same kind replaces an older one that was never decided.
    const newest = conv.turns.flatMap((turn) => turn.proposals).filter((candidate) => candidate.kind === proposal.kind).at(-1);
    if (newest && newest.proposal_id !== proposal.proposal_id) return { ...proposal, status: 'expired', result_id: null };
    return { ...proposal, status: 'pending', result_id: null };
  }

  const withStatus = (conv: Conversation, turn: CopilotoTurn): CopilotoTurn => ({ ...turn, proposals: turn.proposals.map((proposal) => derive(conv, proposal)) });

  /** The document the revision shows: its own, or its parent's while it is a draft. */
  async function documentOf(projectId: string, revision: Revision): Promise<CubicacionRevisionDocument | null> {
    if (revision.result) return revision.result;
    if (!revision.based_on_revision_id) return null;
    const parent = await cubicacion.getRevision(projectId, revision.based_on_revision_id);
    return parent.result;
  }

  function evidenceLinks(doc: CubicacionRevisionDocument, item: CubicacionItem): CopilotoEvidenceLink[] {
    return item.evidence_ids.flatMap((evidenceId) => {
      const evidence = doc.evidence.find((candidate) => candidate.id === evidenceId);
      return evidence ? [{ evidence_id: evidence.id, page_id: evidence.page_id ?? null, label: evidence.locator }] : [];
    });
  }

  /** The whole request of the child, as the server builds it: the inputs of the parent plus the feedback (like RefineCard). */
  function refineInput(revision: Revision, feedbackIds: string[]): CopilotoRefineInput {
    const input = revision.input!;
    return {
      ...(input.sources ? { sources: input.sources } : {}),
      ...(input.document_ids?.length ? { document_ids: input.document_ids } : {}),
      ...(input.scope ? { scope: input.scope } : {}),
      based_on_revision_id: revision.id,
      feedback_ids: feedbackIds,
    };
  }

  const proposal = (fields: Omit<CopilotoProposal, 'proposal_id' | 'status' | 'result_id'>): CopilotoProposal => ({
    proposal_id: uuid(),
    status: 'pending',
    result_id: null,
    ...fields,
  });

  const reply = (text: string, extra: Partial<Reply> = {}): Reply => ({ text, proposals: [], afinar: null, evidence_links: [], ...extra });

  async function answer(projectId: string, revision: Revision, content: string): Promise<Reply> {
    const text = normalize(content);
    const doc = await documentOf(projectId, revision);
    const item12 = doc?.items.find((item) => item.id === '1.2');
    const completed = revision.status === 'completed';
    const writable = completed || revision.status === 'draft';

    if (/internet|google|web|precio|norma/.test(text)) {
      return reply('Solo puedo ayudarte con esta revisión: explicar partidas, revisar lo que falta y preparar correcciones para que las confirmes. No busco en internet ni doy precios.');
    }
    if (/%|por ciento|porciento|sumale|agregale/.test(text)) {
      return reply('No calculo cantidades. Dime la cifra exacta de la partida, con su unidad, y preparo la corrección para que la confirmes.');
    }
    if (item12 && /\b1\.2\b/.test(text) && /\b166\b/.test(text)) {
      if (!writable) return reply('Esta revisión todavía no se puede corregir: espera a que termine.');
      return reply(`Preparé la corrección de la partida 1.2: de ${quantityText(item12)} a 166 ml. Revísala y confírmala; después puedo pedir una revisión nueva que la incorpore.`, {
        proposals: [
          proposal({
            kind: 'feedback',
            summary: `Partida 1.2 · corregir cantidad: ${quantityText(item12)} → 166 ml`,
            feedback: { target: { type: 'item', id: '1.2' }, action: 'edit_quantity', corrected_quantity: 166, corrected_unit: 'ml', rationale: content.trim() },
            refine: null,
          }),
        ],
      });
    }
    if (/refin|aplica|revision nueva/.test(text)) {
      if (!completed) return reply('Solo se puede refinar una revisión completa.');
      const feedback = await cubicacion.listFeedback(projectId, revision.id);
      if (!revision.input) return reply('Esta revisión se editó a mano: sus correcciones ya se aplicaron al cerrarla.');
      if (feedback.length === 0) return reply('Esta revisión no tiene correcciones guardadas. Dime qué partida quieres corregir y la preparo.');
      return reply(`Hay ${feedback.length === 1 ? 'una corrección guardada' : `${feedback.length} correcciones guardadas`}. Si confirmas, pido una revisión nueva que las incorpore; esta no cambia.`, {
        proposals: [
          proposal({
            kind: 'refine',
            summary: `Pedir una revisión nueva con ${feedback.length === 1 ? '1 corrección' : `${feedback.length} correcciones`}`,
            feedback: null,
            refine: refineInput(revision, feedback.map((fb) => fb.id)),
          }),
        ],
      });
    }
    if (/a mano|manual|editar/.test(text)) {
      if (!completed) return reply('Solo se puede editar a mano una revisión completa.');
      return reply('Puedo abrir una edición a mano de esta revisión: un borrador donde corriges partidas sin volver a llamar al agente. Confirma para crearlo.', {
        proposals: [proposal({ kind: 'edit', summary: `Editar a mano la revisión ${revision.revision_number}`, feedback: null, refine: null })],
      });
    }
    if (item12 && doc && /\b1\.2\b/.test(text)) {
      const assumptions = item12.assumptions?.length ? ` Supuesto: ${item12.assumptions[0]}` : '';
      const missing = item12.missing_information?.length ? ` ${item12.missing_information[0]}` : '';
      return reply(`La partida 1.2 (${item12.description}) quedó ${STATUS_TEXT[item12.status]} en ${quantityText(item12)}, con la fórmula ${item12.formula ?? 'sin fórmula'}.${assumptions}${missing}`, {
        evidence_links: evidenceLinks(doc, item12),
        afinar: { tema: '¿Tienes la medida del deslinde?', opciones: ['El 1.2 son 166 ml', 'Todavía no la tengo'] },
      });
    }
    if (/falta|pendiente|pregunta/.test(text) && item12) {
      return reply(`La partida estimada que más conviene confirmar es la 1.2: ${item12.missing_information?.[0] ?? 'falta el dato del deslinde.'} ¿Cuánto mide el cierro del predio?`, {
        afinar: { tema: 'Largo del cierro provisorio (1.2)', opciones: ['El 1.2 son 166 ml', 'Dejar 164 ml como está', 'No lo sé todavía'] },
      });
    }
    if (/dejar|como esta|no lo se|todavia no/.test(text)) {
      return reply('Perfecto, no cambio nada. Cuando tengas el dato, escríbemelo con su unidad y preparo la corrección.');
    }
    if (!doc) return reply('La revisión todavía no tiene partidas. Cuando termine te explico el resultado.');
    const counts = doc.summary.counts;
    return reply(
      `La revisión ${revision.revision_number} tiene ${doc.items.length} partidas: ${counts.measured} medidas, ${counts.calculated} calculadas, ${counts.estimated} estimadas y ${counts.pending} pendientes. Las estimadas dependen de supuestos; puedo recorrerlas contigo.`,
      { afinar: { tema: '¿Qué quieres revisar?', opciones: ['¿Qué falta por confirmar?', '¿De dónde sale el 1.2?', 'Editar a mano'] } },
    );
  }

  const copiloto: CopilotoApi = {
    history: (projectId, revisionId) =>
      respond(async (): Promise<CopilotoHistory> => {
        await cubicacion.getRevision(projectId, revisionId);
        const conv = conversation(projectId, revisionId);
        return { conversation_id: conv.id, turns: conv.turns.map((turn) => withStatus(conv, turn)) };
      }),
    send: (projectId, revisionId, input) =>
      respond(async () => {
        const revision = await cubicacion.getRevision(projectId, revisionId);
        const conv = conversation(projectId, revisionId);
        const previous = conv.bodies.get(input.message_id);
        if (previous !== undefined) {
          if (previous !== input.content) throw new ApiError(409, 'message_conflict', 'message_id reused with another body');
          return withStatus(conv, conv.turns.find((turn) => turn.message_id === input.message_id)!);
        }
        const content = input.content.trim();
        if (!content) throw new ApiError(422, 'validation_error', 'empty message');
        const capped = conv.spent + TURN_COST_USD > CAP_USD;
        const answered = capped
          ? reply('Esta conversación llegó a su tope de gasto. Puedes seguir revisando la tabla o empezar una conversación nueva.')
          : await answer(projectId, revision, content);
        if (!capped) conv.spent += TURN_COST_USD;
        const turn: CopilotoTurn = {
          message_id: input.message_id,
          user_text: content,
          status: capped ? 'capped' : 'completed',
          ...answered,
          usage: { cost_usd: capped ? null : TURN_COST_USD, spent_usd: conv.spent, cap_usd: CAP_USD },
          created_at: now().toISOString(),
        };
        conv.bodies.set(input.message_id, input.content);
        conv.turns.push(turn);
        return withStatus(conv, turn);
      }),
    dismiss: (projectId, revisionId, proposalId) =>
      respond(() => {
        const conv = conversation(projectId, revisionId);
        const found = conv.turns.flatMap((turn) => turn.proposals).find((candidate) => candidate.proposal_id === proposalId);
        if (!found) throw new ApiError(404, 'not_found', 'proposal not found');
        if (derive(conv, found).status === 'pending') conv.dismissed.add(proposalId);
        return derive(conv, found);
      }),
    reset: (projectId, revisionId) =>
      respond(() => {
        conversations.delete(`${projectId}/${revisionId}`);
        return { conversation_id: conversation(projectId, revisionId).id };
      }),
  };

  const record = <T extends { id: string }>(key: string, call: Promise<T>): Promise<T> =>
    call.then((value) => {
      created.set(key, value.id);
      return value;
    });

  return {
    copiloto,
    /** The id of what the browser created with this idempotency key, if anything. */
    createdWith: (key: string) => created.get(key),
    cubicacion: {
      ...cubicacion,
      createRevision: (projectId, input, key) => record(key, cubicacion.createRevision(projectId, input, key)),
      createFeedback: (projectId, revisionId, input, key) => record(key, cubicacion.createFeedback(projectId, revisionId, input, key)),
      editRevision: (projectId, revisionId, key) => record(key, cubicacion.editRevision(projectId, revisionId, key)),
    },
  };
}
