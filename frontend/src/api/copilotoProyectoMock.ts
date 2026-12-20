import type { CopilotoApi, CopilotoProposal, CopilotoTurn } from './copiloto';
import type { CopilotoContext, ProjectCopilotoApi, ProjectHistory, ProjectProposal, ProjectTurn } from './copilotoProyecto';
import type { CubicacionApi } from './cubicacion';
import { ApiError } from './errors';

export type MockProjectCopilotoOptions = {
  delayMs?: number;
  uuid?: () => string;
  now?: () => Date;
};

const TURN_COST_USD = 0.006;
const CAP_USD = 1;

type Conversation = {
  id: string;
  turns: ProjectTurn[];
  bodies: Map<string, string>;
  dismissed: Set<string>;
  /** Server-confirmed proposals: who and when. */
  confirmed: Map<string, { by: string; at: string }>;
  spent: number;
};

type Reply = Pick<ProjectTurn, 'text' | 'proposals' | 'afinar' | 'evidence_links'>;

const normalize = (text: string) => text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/**
 * The copiloto of the project in memory, for `npm run dev:mock` and the tests. In a cubicación revision it answers
 * with the scripted copiloto of spec 012 (same proposals, written by the browser); in Estudio and Propuesta it runs
 * the scripted flow «volver a presupuestar»: adopt the held 1.2 → approve and include it → update the budget → freeze
 * the offer, each one a proposal the server confirms. The study and the budget of the simulation do not change: the
 * proposals only read as confirmed.
 */
export function createMockProjectCopiloto(
  revisionCopiloto: CopilotoApi,
  cubicacion: CubicacionApi,
  createdWith: (key: string) => string | undefined,
  options: MockProjectCopilotoOptions = {},
): ProjectCopilotoApi {
  const delayMs = options.delayMs ?? 0;
  const uuid = options.uuid ?? (() => crypto.randomUUID());
  const now = options.now ?? (() => new Date());
  const conversations = new Map<string, Conversation>();

  const respond = async <T>(value: () => T | Promise<T>): Promise<T> => {
    if (delayMs > 0) await new Promise((resolve) => setTimeout(resolve, delayMs));
    else await Promise.resolve();
    return structuredClone(await value());
  };

  function conversation(projectId: string): Conversation {
    let found = conversations.get(projectId);
    if (!found) {
      found = { id: uuid(), turns: [], bodies: new Map(), dismissed: new Set(), confirmed: new Map(), spent: 0 };
      conversations.set(projectId, found);
    }
    return found;
  }

  const allProposals = (conv: Conversation) => conv.turns.flatMap((turn) => turn.proposals);

  function derive(conv: Conversation, proposal: ProjectProposal): ProjectProposal {
    const open = { result_id: null, result: null, confirmed_by: null, confirmed_at: null };
    const browserResult = proposal.confirm_via === 'browser' ? createdWith(proposal.proposal_id) : undefined;
    if (browserResult) return { ...proposal, ...open, status: 'confirmed', result_id: browserResult };
    const confirmed = conv.confirmed.get(proposal.proposal_id);
    if (confirmed) {
      return { ...proposal, status: 'confirmed', result_id: proposal.target?.id ?? null, result: { simulated: true }, confirmed_by: confirmed.by, confirmed_at: confirmed.at };
    }
    if (conv.dismissed.has(proposal.proposal_id)) return { ...proposal, ...open, status: 'dismissed' };
    const newest = allProposals(conv).filter((candidate) => candidate.kind === proposal.kind).at(-1);
    if (newest && newest.proposal_id !== proposal.proposal_id) return { ...proposal, ...open, status: 'expired' };
    return { ...proposal, ...open, status: 'pending' };
  }

  const withStatus = (conv: Conversation, turn: ProjectTurn): ProjectTurn => ({ ...turn, proposals: turn.proposals.map((proposal) => derive(conv, proposal)) });

  const reply = (text: string, extra: Partial<Reply> = {}): Reply => ({ text, proposals: [], afinar: null, evidence_links: [], ...extra });

  const serverProposal = (fields: Pick<ProjectProposal, 'kind' | 'summary' | 'target' | 'changes'> & Partial<Pick<ProjectProposal, 'budget_preview'>>): ProjectProposal => ({
    proposal_id: uuid(),
    status: 'pending',
    confirm_via: 'server',
    budget_preview: null,
    feedback: null,
    refine: null,
    result_id: null,
    result: null,
    confirmed_by: null,
    confirmed_at: null,
    ...fields,
  });

  /** A proposal of the copiloto of the revision, as the project conversation shows it. */
  /** A proposal of the copiloto of the revision as the project conversation returns it (contract 05 §8). */
  function fromRevision(proposal: CopilotoProposal): ProjectProposal {
    return {
      proposal_id: proposal.proposal_id,
      kind: proposal.kind,
      status: proposal.status,
      summary: proposal.summary,
      confirm_via: 'browser',
      target: null,
      changes: [],
      budget_preview: null,
      feedback: proposal.feedback,
      refine: proposal.refine,
      result_id: null,
      result: null,
      confirmed_by: null,
      confirmed_at: null,
    };
  }

  async function cubicacionReply(projectId: string, revisionId: string, messageId: string, content: string): Promise<Reply> {
    const turn: CopilotoTurn = await revisionCopiloto.send(projectId, revisionId, { message_id: messageId, content });
    return { text: turn.text, afinar: turn.afinar, evidence_links: turn.evidence_links, proposals: turn.proposals.map(fromRevision) };
  }

  const ITEM = { type: 'study_item' as const, id: 'item-1.2', label: '1.2 Cierro provisorio de placa OSB h=2,4 m pintado' };
  const BUDGET = (projectId: string) => ({ type: 'budget' as const, id: projectId, label: 'Presupuesto de trabajo' });

  function studyReply(projectId: string, conv: Conversation, view: CopilotoContext['view'], content: string): Reply {
    const text = normalize(content);
    const done = (kind: ProjectProposal['kind']) => allProposals(conv).some((proposal) => proposal.kind === kind && derive(conv, proposal).status === 'confirmed');

    if (/internet|google|web|norma/.test(text)) {
      return reply('Solo trabajo con los datos de este proyecto: la cubicación, el estudio y el presupuesto. No busco en internet.');
    }
    if (/%|por ciento|sumale|agregale/.test(text)) {
      return reply('No calculo cantidades ni porcentajes por mi cuenta. Dime la cifra exacta y preparo el cambio para que lo confirmes.');
    }
    if (/congel|oferta/.test(text)) {
      if (!done('presupuesto_actualizar')) return reply('Antes de congelar la oferta conviene actualizar el presupuesto con la versión nueva de la 1.2.', { afinar: { tema: 'Siguiente paso', opciones: ['Actualizar el presupuesto'] } });
      return reply('El presupuesto no tiene bloqueos. Si confirmas, congelo la oferta con la versión actual del presupuesto.', {
        proposals: [
          serverProposal({
            kind: 'oferta_congelar',
            summary: 'Congelar la oferta',
            target: { type: 'offer', id: projectId, label: 'Oferta del estudio' },
            changes: [{ label: 'Oferta', before: null, after: 'Congelada con la versión vigente del presupuesto' }],
          }),
        ],
      });
    }
    if (/actualiz/.test(text)) {
      return reply('Preparé la actualización del presupuesto: la 1.2 pasa a su versión vigente con el mismo precio unitario. Las demás selecciones no cambian.', {
        proposals: [
          serverProposal({
            kind: 'presupuesto_actualizar',
            summary: 'Actualizar el presupuesto con la versión vigente de la 1.2',
            target: BUDGET(projectId),
            changes: [
              { label: '1.2 · versión de la partida', before: 'v1', after: 'v2' },
              { label: '1.2 · cantidad', before: '164 ml', after: '166 ml' },
              { label: 'Total', before: '$ 412.580.000', after: '$ 412.651.000' },
            ],
            budget_preview: { currency: 'CLP', total_before: '412580000', total_after: '412651000', blockers_after: [] },
          }),
        ],
        afinar: { tema: 'Después', opciones: ['Congelar la oferta'] },
      });
    }
    if (/aprob|inclu/.test(text)) {
      return reply('La 1.2 ya tiene cantidad (166 ml), así que se puede aprobar e incluir. Confirma la decisión con tu nombre.', {
        proposals: [
          serverProposal({
            kind: 'estudio_decision',
            summary: 'Aprobar e incluir la 1.2',
            target: ITEM,
            changes: [
              { label: 'Aprobación', before: 'Pendiente', after: 'Aprobada' },
              { label: 'Inclusión', before: 'Pendiente', after: 'Incluida' },
            ],
          }),
        ],
        afinar: { tema: 'Siguiente paso', opciones: ['Actualizar el presupuesto'] },
      });
    }
    if (/adopt|retenid/.test(text) || /presupuest|falta|volver/.test(text)) {
      return reply(
        'La última corrida está publicada en el estudio. Queda 1 partida retenida por revisión profesional (1.2, cierro provisorio: 164 → 166 ml) y después hay que aprobarla, incluirla y actualizar el presupuesto. Vamos en orden: primero adoptar la 1.2.',
        {
          proposals: [
            serverProposal({
              kind: 'estudio_adoptar',
              summary: 'Adoptar la propuesta retenida de la 1.2',
              target: { type: 'publication_entry', id: 'pub-1:1.2', label: ITEM.label },
              changes: [
                { label: 'Cantidad', before: '164 ml', after: '166 ml' },
                { label: 'Versión', before: 'v1', after: 'v2 (decisiones pendientes)' },
              ],
            }),
          ],
          afinar: { tema: 'Siguiente paso', opciones: ['Aprobar e incluir la 1.2', 'Actualizar el presupuesto'] },
        },
      );
    }
    const where = view === 'propuesta' ? 'el presupuesto y la oferta' : 'el estudio por partida';
    return reply(`Puedo revisar ${where} contigo: qué falta para presupuestar, qué partidas están retenidas o pendientes de aprobar y qué cambia en el total.`, {
      afinar: { tema: '¿Por dónde parto?', opciones: ['¿Qué falta para presupuestar?', 'Volver a presupuestar con la última revisión'] },
    });
  }

  return {
    history: (projectId) =>
      respond((): ProjectHistory => {
        const conv = conversation(projectId);
        return { conversation_id: conv.id, turns: conv.turns.map((turn) => withStatus(conv, turn)) };
      }),
    send: (projectId, input) =>
      respond(async () => {
        const conv = conversation(projectId);
        const body = JSON.stringify([input.content, input.via, input.context]);
        const previous = conv.bodies.get(input.message_id);
        if (previous !== undefined) {
          if (previous !== body) throw new ApiError(409, 'message_conflict', 'message_id reused with another body');
          return withStatus(conv, conv.turns.find((turn) => turn.message_id === input.message_id)!);
        }
        const content = input.content.trim();
        if (!content) throw new ApiError(422, 'validation_error', 'empty message');
        if (input.context.view === 'cubicacion' && !input.context.revision_id) throw new ApiError(422, 'validation_error', 'cubicacion needs revision_id');
        const capped = conv.spent + TURN_COST_USD > CAP_USD;
        let answered: Reply;
        if (capped) answered = reply('La conversación llegó a su límite de uso. Puedes empezar una nueva.');
        else if (input.context.view === 'cubicacion' && input.context.revision_id) {
          await cubicacion.getRevision(projectId, input.context.revision_id);
          answered = await cubicacionReply(projectId, input.context.revision_id, `${conv.id}:${input.message_id}`, content);
        } else answered = studyReply(projectId, conv, input.context.view, content);
        if (!capped) conv.spent += TURN_COST_USD;
        const turn: ProjectTurn = {
          message_id: input.message_id,
          user_text: content,
          status: capped ? 'capped' : 'completed',
          ...answered,
          usage: { cost_usd: capped ? null : TURN_COST_USD, spent_usd: conv.spent, cap_usd: CAP_USD },
          created_at: now().toISOString(),
          context: { view: input.context.view, revision_id: input.context.view === 'cubicacion' ? (input.context.revision_id ?? null) : null },
        };
        conv.bodies.set(input.message_id, body);
        conv.turns.push(turn);
        return withStatus(conv, turn);
      }),
    dismiss: (projectId, proposalId) =>
      respond(() => {
        const conv = conversation(projectId);
        const found = allProposals(conv).find((candidate) => candidate.proposal_id === proposalId);
        if (!found) throw new ApiError(404, 'not_found', 'proposal not found');
        if (derive(conv, found).status === 'pending') conv.dismissed.add(proposalId);
        return derive(conv, found);
      }),
    confirm: (projectId, proposalId, input) =>
      respond(() => {
        const conv = conversation(projectId);
        const found = allProposals(conv).find((candidate) => candidate.proposal_id === proposalId);
        if (!found) throw new ApiError(404, 'not_found', 'proposal not found');
        if (found.confirm_via !== 'server') throw new ApiError(409, 'proposal_not_pending', 'confirmed by the browser', { proposal_id: proposalId, reason: 'confirm_via_browser' });
        if (!input.reviewer.trim()) throw new ApiError(422, 'validation_error', 'reviewer required');
        const current = derive(conv, found);
        // Idempotent: a second confirm answers the same result.
        if (current.status === 'confirmed') return current;
        if (current.status !== 'pending') throw new ApiError(409, 'proposal_not_pending', `proposal is ${current.status}`, { proposal_id: proposalId, reason: current.status });
        conv.confirmed.set(proposalId, { by: input.reviewer.trim(), at: now().toISOString() });
        return derive(conv, found);
      }),
    reset: (projectId) =>
      respond(() => {
        conversations.delete(projectId);
        return { conversation_id: conversation(projectId).id };
      }),
  };
}
