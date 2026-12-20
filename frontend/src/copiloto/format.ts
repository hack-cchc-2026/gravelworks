import type { ProjectProposal, ProjectProposalKind, ProposalChange } from '../api/copilotoProyecto';
import { ACTION_LABEL, formatAmount, unitLabel } from '../cubicacion/format';

export const KIND_LABEL: Record<ProjectProposalKind, string> = {
  feedback: 'Corrección',
  refine: 'Revisión nueva',
  edit: 'Edición a mano',
  estudio_adoptar: 'Adoptar en el estudio',
  estudio_cantidad: 'Cantidad del estudio',
  estudio_decision: 'Decisión del estudio',
  presupuesto_actualizar: 'Actualizar presupuesto',
  oferta_congelar: 'Congelar oferta',
};

/** Longest rationale shown before «Ver todo». */
export const RATIONALE_PREVIEW = 500;
export const NO_VALUE = '—';

/** A page id the panel accepts in a route; anything else is shown as a citation, not a link. */
export const SAFE_ID = /^[A-Za-z0-9_-]{1,64}$/;

/** For the 012 kinds (no `changes`): what «Confirmar» really sends, read from the payload. */
export function payloadRows(proposal: ProjectProposal): ProposalChange[] | null {
  if (proposal.kind === 'feedback' && proposal.feedback) {
    const fb = proposal.feedback;
    const rows: ProposalChange[] = [
      { label: fb.target.type === 'item' ? 'Partida' : 'Objetivo', before: null, after: fb.target.type === 'item' ? fb.target.id : `${fb.target.type} ${fb.target.id}` },
      { label: 'Acción', before: null, after: ACTION_LABEL[fb.action] },
    ];
    if (fb.action === 'edit_quantity') rows.push({ label: 'Cantidad corregida', before: null, after: `${formatAmount(fb.corrected_quantity)} ${unitLabel(fb.corrected_unit)}` });
    if (fb.action === 'edit_scope') rows.push({ label: 'Alcance corregido', before: null, after: fb.corrected_scope });
    return rows;
  }
  if (proposal.kind === 'refine' && proposal.refine) {
    const count = proposal.refine.feedback_ids.length;
    return [{ label: 'Revisión nueva', before: null, after: count === 1 ? 'Incluye 1 corrección' : `Incluye ${count} correcciones` }];
  }
  if (proposal.kind === 'edit') return [{ label: 'Acción', before: null, after: 'Crear revisión editable' }];
  return null;
}

/** Whether «Confirmar» has what it needs: a payload for the browser kinds, a description for the server kinds. */
export function isComplete(proposal: ProjectProposal): boolean {
  if (proposal.confirm_via === 'server') return proposal.changes.length > 0 || proposal.budget_preview !== null;
  return payloadRows(proposal) !== null;
}

