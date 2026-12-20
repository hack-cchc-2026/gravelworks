import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef } from 'react';
import type { CopilotoHistory, CopilotoProposal, CopilotoTurn, CopilotoVia } from '../api/copiloto';
import { useApi } from '../api/context';
import { ApiError } from '../api/errors';
import { queryKeys } from '../api/queries';
import { MANIFEST_CODES } from './queries';

/** The conversation of the copiloto on a revision, with the status of each proposal as the server derives it. */
export function useCopilotoHistory(projectId: string, revisionId: string) {
  const api = useApi();
  return useQuery({ queryKey: queryKeys.copiloto(projectId, revisionId), queryFn: () => api.copiloto.history(projectId, revisionId) });
}

/** The stored turn replaces the one with its message id, or goes at the end. */
function withTurn(history: CopilotoHistory | undefined, turn: CopilotoTurn): CopilotoHistory | undefined {
  if (!history) return history;
  const exists = history.turns.some((candidate) => candidate.message_id === turn.message_id);
  return { ...history, turns: exists ? history.turns.map((candidate) => (candidate.message_id === turn.message_id ? turn : candidate)) : [...history.turns, turn] };
}

export type CopilotoSend = { content: string; via: CopilotoVia };

/**
 * One message to the copiloto. Each new message gets a new `message_id`; a retry of the same text after a network or
 * server failure sends the same id, so the server answers the stored turn instead of answering twice. A refusal (4xx)
 * ends the intent.
 */
export function useSendCopiloto(projectId: string, revisionId: string) {
  const api = useApi();
  const queryClient = useQueryClient();
  const intent = useRef<{ id: string; content: string; via: CopilotoVia } | null>(null);
  return useMutation({
    mutationFn: ({ content, via }: CopilotoSend) => {
      const current = intent.current;
      const id = current && current.content === content && current.via === via ? current.id : crypto.randomUUID();
      intent.current = { id, content, via };
      return api.copiloto.send(projectId, revisionId, { message_id: id, content, via });
    },
    onSuccess: (turn) => {
      intent.current = null;
      queryClient.setQueryData<CopilotoHistory>(queryKeys.copiloto(projectId, revisionId), (history) => withTurn(history, turn));
    },
    onError: (error) => {
      console.error('copiloto send failed', error instanceof ApiError ? error.code : '', error);
      if (error instanceof ApiError && error.status >= 400 && error.status < 500) intent.current = null;
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: queryKeys.copiloto(projectId, revisionId) }),
  });
}

/** «Descartar»: the proposal reads dismissed from then on. */
export function useDismissProposal(projectId: string, revisionId: string) {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (proposalId: string) => api.copiloto.dismiss(projectId, revisionId, proposalId),
    onSuccess: (proposal) =>
      queryClient.setQueryData<CopilotoHistory>(queryKeys.copiloto(projectId, revisionId), (history) =>
        history && {
          ...history,
          turns: history.turns.map((turn) => ({ ...turn, proposals: turn.proposals.map((candidate) => (candidate.proposal_id === proposal.proposal_id ? proposal : candidate)) })),
        },
      ),
    onError: (error) => console.error('copiloto dismiss failed', error instanceof ApiError ? error.code : '', error),
    onSettled: () => queryClient.invalidateQueries({ queryKey: queryKeys.copiloto(projectId, revisionId) }),
  });
}

/** What a confirmed proposal created: a feedback stays on the revision; a refinement or an edition opens a new revision. */
export type ConfirmResult = { kind: 'feedback'; id: string } | { kind: 'revision'; id: string };

/**
 * «Confirmar»: the person writes what the copiloto proposed, with the existing routes of contract 03 and
 * `Idempotency-Key = proposal_id`, so a retry (or a second click elsewhere) never creates twice and the server can
 * derive the proposal as confirmed. It invalidates what `useCreateFeedback`, `useCreateCubicacion` and
 * `useEditCubicacion` invalidate, plus the conversation.
 */
export function useConfirmProposal(projectId: string, revisionId: string) {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (shown: CopilotoProposal): Promise<ConfirmResult> => {
      // Read the conversation again before writing: only a proposal of this revision, still pending and with the
      // payload the person saw, is written.
      const history = await queryClient.fetchQuery({
        queryKey: queryKeys.copiloto(projectId, revisionId),
        queryFn: () => api.copiloto.history(projectId, revisionId),
        staleTime: 0,
      });
      const proposal = history.turns.flatMap((turn) => turn.proposals).find((candidate) => candidate.proposal_id === shown.proposal_id);
      if (!proposal) throw new ApiError(409, 'proposal_mismatch', 'proposal is not of the open revision');
      if (proposal.status !== 'pending') throw new ApiError(409, 'proposal_not_pending', `proposal is ${proposal.status}`);
      if (proposal.kind !== shown.kind || JSON.stringify(proposal.feedback) !== JSON.stringify(shown.feedback) || JSON.stringify(proposal.refine) !== JSON.stringify(shown.refine)) {
        throw new ApiError(409, 'proposal_not_pending', 'proposal changed since it was shown');
      }
      if (proposal.kind === 'refine' && proposal.refine && proposal.refine.based_on_revision_id !== revisionId) {
        throw new ApiError(409, 'proposal_mismatch', 'refine is based on another revision');
      }
      const key = proposal.proposal_id;
      switch (proposal.kind) {
        case 'feedback': {
          if (!proposal.feedback) throw new ApiError(422, 'validation_error', 'feedback proposal without feedback');
          const saved = await api.cubicacion.createFeedback(projectId, revisionId, proposal.feedback, key);
          await queryClient.invalidateQueries({ queryKey: queryKeys.cubicacionFeedback(projectId, revisionId) });
          return { kind: 'feedback', id: saved.id };
        }
        case 'refine': {
          if (!proposal.refine) throw new ApiError(422, 'validation_error', 'refine proposal without request');
          const child = await api.cubicacion.createRevision(projectId, proposal.refine, key);
          await queryClient.invalidateQueries({ queryKey: queryKeys.cubicaciones(projectId), exact: true });
          return { kind: 'revision', id: child.id };
        }
        case 'edit': {
          const draft = await api.cubicacion.editRevision(projectId, revisionId, key);
          await queryClient.invalidateQueries({ queryKey: queryKeys.cubicaciones(projectId), exact: true });
          return { kind: 'revision', id: draft.id };
        }
      }
    },
    onError: (error, proposal) => {
      console.error('copiloto confirm failed', error instanceof ApiError ? error.code : '', error);
      // Like useCreateCubicacion: the antecedents moved under the person, show them as they are now.
      if (proposal.kind === 'refine' && error instanceof ApiError && MANIFEST_CODES.has(error.code)) void queryClient.invalidateQueries({ queryKey: queryKeys.cubicacionManifest(projectId) });
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: queryKeys.copiloto(projectId, revisionId) }),
  });
}

/** «Nueva conversación». */
export function useResetCopiloto(projectId: string, revisionId: string) {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api.copiloto.reset(projectId, revisionId),
    onSettled: () => queryClient.invalidateQueries({ queryKey: queryKeys.copiloto(projectId, revisionId) }),
  });
}
