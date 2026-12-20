import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef } from 'react';
import type { CopilotoVia } from '../api/copiloto';
import type { CopilotoContext, ProjectHistory, ProjectProposal, ProjectTurn } from '../api/copilotoProyecto';
import { useApi } from '../api/context';
import { ApiError } from '../api/errors';
import { queryKeys } from '../api/queries';
import { MANIFEST_CODES } from '../cubicacion/queries';

const logError = (what: string) => (error: unknown) => console.error(`copiloto ${what} failed`, error instanceof ApiError ? error.code : '', error);

/** The conversation of the project, with the status of each proposal as the server derives it. */
export function useCopilotoHistory(projectId: string) {
  const api = useApi();
  return useQuery({ queryKey: queryKeys.copilotoProyecto(projectId), queryFn: () => api.copilotoProyecto.history(projectId) });
}

/** Proposals still waiting for the person in the conversation of the project. The same query the panel reads. */
export function usePendingProposals(projectId: string): number {
  const history = useCopilotoHistory(projectId);
  return history.data?.turns.reduce((sum, turn) => sum + turn.proposals.filter((proposal) => proposal.status === 'pending').length, 0) ?? 0;
}

function withTurn(history: ProjectHistory | undefined, turn: ProjectTurn): ProjectHistory | undefined {
  if (!history) return history;
  const exists = history.turns.some((candidate) => candidate.message_id === turn.message_id);
  return { ...history, turns: exists ? history.turns.map((candidate) => (candidate.message_id === turn.message_id ? turn : candidate)) : [...history.turns, turn] };
}

function withProposal(history: ProjectHistory | undefined, proposal: ProjectProposal): ProjectHistory | undefined {
  return (
    history && {
      ...history,
      turns: history.turns.map((turn) => ({ ...turn, proposals: turn.proposals.map((candidate) => (candidate.proposal_id === proposal.proposal_id ? proposal : candidate)) })),
    }
  );
}

export type CopilotoSend = { content: string; via: CopilotoVia; context: CopilotoContext };

/**
 * One message. Each new message gets a new `message_id`; a retry of the same message (same text, way and context)
 * after a network or server failure sends the same id, so the server never answers twice. A refusal ends the intent.
 */
export function useSendCopiloto(projectId: string) {
  const api = useApi();
  const queryClient = useQueryClient();
  const intent = useRef<{ id: string; body: string } | null>(null);
  return useMutation({
    mutationFn: ({ content, via, context }: CopilotoSend) => {
      const body = JSON.stringify([content, via, context]);
      const id = intent.current?.body === body ? intent.current.id : crypto.randomUUID();
      intent.current = { id, body };
      return api.copilotoProyecto.send(projectId, { message_id: id, content, via, context });
    },
    onSuccess: (turn) => {
      intent.current = null;
      queryClient.setQueryData<ProjectHistory>(queryKeys.copilotoProyecto(projectId), (history) => withTurn(history, turn));
    },
    onError: (error) => {
      logError('send')(error);
      if (error instanceof ApiError && error.status >= 400 && error.status < 500) intent.current = null;
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: queryKeys.copilotoProyecto(projectId) }),
  });
}

export function useDismissProposal(projectId: string) {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (proposalId: string) => api.copilotoProyecto.dismiss(projectId, proposalId),
    onSuccess: (proposal) => queryClient.setQueryData<ProjectHistory>(queryKeys.copilotoProyecto(projectId), (history) => withProposal(history, proposal)),
    onError: logError('dismiss'),
    onSettled: () => queryClient.invalidateQueries({ queryKey: queryKeys.copilotoProyecto(projectId) }),
  });
}

export function useResetCopiloto(projectId: string) {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api.copilotoProyecto.reset(projectId),
    onError: logError('reset'),
    onSettled: () => queryClient.invalidateQueries({ queryKey: queryKeys.copilotoProyecto(projectId) }),
  });
}

/** What a confirmation did: saved a correction, opened a revision, or the server ran a study or budget change. */
export type ConfirmResult = { kind: 'feedback'; id: string } | { kind: 'revision'; id: string } | { kind: 'server'; proposal: ProjectProposal };

export type ConfirmInput = { proposal: ProjectProposal; reviewer: string };

/** The parts of a proposal that decide what is written: if any of them changed, the person did not see it. */
const payloadOf = (proposal: ProjectProposal) =>
  JSON.stringify([proposal.kind, proposal.confirm_via, proposal.target, proposal.changes, proposal.budget_preview, proposal.feedback, proposal.refine]);

const mismatch = (why: string) => new ApiError(409, 'proposal_mismatch', why);

/**
 * «Confirmar». It first reads the conversation again: only a proposal of this project, still pending, with the payload
 * the person saw, is written.
 * - `confirm_via = browser` (cubicación, spec 012): the routes of contract 03 with `Idempotency-Key = proposal_id`,
 *   only on the revision that is open, with the same invalidations as the hooks of the cubicación.
 * - `confirm_via = server` (study and budget): `POST /copiloto/proposals/{id}/confirm` with the person's name; the
 *   study and its budget are asked again.
 */
export function useConfirmProposal(projectId: string, context: CopilotoContext | null) {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ proposal: shown, reviewer }: ConfirmInput): Promise<ConfirmResult> => {
      const history = await queryClient.fetchQuery({
        queryKey: queryKeys.copilotoProyecto(projectId),
        queryFn: () => api.copilotoProyecto.history(projectId),
        staleTime: 0,
      });
      const turn = history.turns.find((candidate) => candidate.proposals.some((entry) => entry.proposal_id === shown.proposal_id));
      const proposal = turn?.proposals.find((candidate) => candidate.proposal_id === shown.proposal_id);
      if (!turn || !proposal) throw mismatch('proposal is not in the conversation');
      if (proposal.status !== 'pending') throw new ApiError(409, 'proposal_not_pending', `proposal is ${proposal.status}`);
      if (payloadOf(proposal) !== payloadOf(shown)) throw new ApiError(409, 'proposal_not_pending', 'proposal changed since it was shown');

      if (proposal.confirm_via === 'server') {
        const who = reviewer.trim();
        if (!who) throw new ApiError(422, 'reviewer_required', 'reviewer required');
        const done = await api.copilotoProyecto.confirm(projectId, proposal.proposal_id, { reviewer: who });
        // Study items, publications and the budget all live under the study key.
        await queryClient.invalidateQueries({ queryKey: queryKeys.study(projectId) });
        return { kind: 'server', proposal: done };
      }

      const revisionId = context?.view === 'cubicacion' ? context.revision_id : undefined;
      if (!revisionId) throw mismatch('no revision open');
      // A cubicación proposal belongs to the revision its turn was asked about.
      if (turn.context.revision_id !== revisionId) throw mismatch('proposal of another revision');
      const key = proposal.proposal_id;
      switch (proposal.kind) {
        case 'feedback': {
          if (!proposal.feedback) throw mismatch('feedback proposal without feedback');
          const saved = await api.cubicacion.createFeedback(projectId, revisionId, proposal.feedback, key);
          await queryClient.invalidateQueries({ queryKey: queryKeys.cubicacionFeedback(projectId, revisionId) });
          return { kind: 'feedback', id: saved.id };
        }
        case 'refine': {
          if (!proposal.refine) throw mismatch('refine proposal without request');
          if (proposal.refine.based_on_revision_id !== revisionId) throw mismatch('refine based on another revision');
          const child = await api.cubicacion.createRevision(projectId, proposal.refine, key);
          await queryClient.invalidateQueries({ queryKey: queryKeys.cubicaciones(projectId), exact: true });
          return { kind: 'revision', id: child.id };
        }
        case 'edit': {
          const draft = await api.cubicacion.editRevision(projectId, revisionId, key);
          await queryClient.invalidateQueries({ queryKey: queryKeys.cubicaciones(projectId), exact: true });
          return { kind: 'revision', id: draft.id };
        }
        default:
          throw mismatch(`${proposal.kind} is confirmed by the server`);
      }
    },
    onSuccess: (result) => {
      if (result.kind === 'server') queryClient.setQueryData<ProjectHistory>(queryKeys.copilotoProyecto(projectId), (history) => withProposal(history, result.proposal));
    },
    onError: (error, { proposal }) => {
      logError('confirm')(error);
      if (proposal.kind === 'refine' && error instanceof ApiError && MANIFEST_CODES.has(error.code)) void queryClient.invalidateQueries({ queryKey: queryKeys.cubicacionManifest(projectId) });
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: queryKeys.copilotoProyecto(projectId) }),
  });
}
