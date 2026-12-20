import type { ProjectProposal, ProjectProposalKind, ProposalChange } from '../api/copilotoProyecto';
import type { CreateFeedbackInput, ReviewFeedback } from '../api/cubicacion';
import { ACTION_LABEL, unitLabel } from '../cubicacion/format';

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

/**
 * The reply of the model is shown as plain text, but models sometimes still write Markdown. The marks are taken
 * out (**bold**, `code`, «# » headings) and the words stay; nothing is turned into a link or HTML. A lone `*`, as in
 * a formula «2*(40+1680/40)», is kept.
 */
export function plainReply(text: string): string {
  return text
    .replace(/\*\*([^*\n]+?)\*\*/g, '$1')
    .replace(/`([^`\n]+)`/g, '$1')
    .replace(/^#{1,6}[ \t]+/gm, '');
}

/** A page id the panel accepts in a route; anything else is shown as a citation, not a link. */
export const SAFE_ID = /^[A-Za-z0-9_-]{1,64}$/;

/** Every digit of the number that is sent, never rounded: what is confirmed is what is read. */
const exact = new Intl.NumberFormat('es-CL', { maximumFractionDigits: 20, useGrouping: true });

export function exactAmount(value: number): string {
  return Number.isFinite(value) ? exact.format(value) : String(value);
}

/** The new value a correction carries, exact: «166,25 ml», the new scope, or nothing for an action without one. */
function newValueOf(fb: CreateFeedbackInput): string | null {
  if (fb.action === 'edit_quantity') return `${exactAmount(fb.corrected_quantity)} ${unitLabel(fb.corrected_unit)}`.trim();
  if (fb.action === 'edit_scope') return fb.corrected_scope;
  return null;
}

/** «1.2 · Corregir cantidad: 166 ml», from what the person saved on the revision. */
function correctionLine(fb: ReviewFeedback): string {
  const value = newValueOf(fb);
  return `${fb.target.id} · ${ACTION_LABEL[fb.action]}${value ? `: ${value}` : ''}`;
}

/**
 * For the 012 kinds (no `changes`): what «Confirmar» really sends, read from the payload. A refine lists each
 * correction it includes, read from the corrections of the revision (only its id when it is not among them), and the
 * scope, documents and sources it asks for.
 */
export function payloadRows(proposal: ProjectProposal, feedback: readonly ReviewFeedback[] = []): ProposalChange[] | null {
  if (proposal.kind === 'feedback' && proposal.feedback) {
    const fb = proposal.feedback;
    const rows: ProposalChange[] = [
      { label: fb.target.type === 'item' ? 'Partida' : 'Objetivo', before: null, after: fb.target.type === 'item' ? fb.target.id : `${fb.target.type} ${fb.target.id}` },
      { label: 'Acción', before: null, after: ACTION_LABEL[fb.action] },
    ];
    if (fb.action === 'edit_quantity') rows.push({ label: 'Cantidad corregida', before: null, after: newValueOf(fb) });
    if (fb.action === 'edit_scope') rows.push({ label: 'Alcance corregido', before: null, after: fb.corrected_scope });
    return rows;
  }
  if (proposal.kind === 'refine' && proposal.refine) {
    const refine = proposal.refine;
    const byId = new Map(feedback.map((fb) => [fb.id, fb]));
    const rows: ProposalChange[] = refine.feedback_ids.map((id, index) => {
      const fb = byId.get(id);
      return { label: `Corrección ${index + 1}`, before: null, after: fb ? correctionLine(fb) : `Corrección ${id} (no está entre las de esta revisión)` };
    });
    if (rows.length === 0) rows.push({ label: 'Correcciones', before: null, after: 'Ninguna' });
    if (refine.scope !== undefined) rows.push({ label: 'Alcance', before: null, after: refine.scope });
    if (refine.document_ids !== undefined) rows.push({ label: 'Documentos', before: null, after: refine.document_ids.length > 0 ? refine.document_ids.join(', ') : 'Ninguno' });
    if (refine.sources !== undefined) {
      rows.push({ label: 'Fuentes', before: null, after: refine.sources.length > 0 ? refine.sources.map((source) => `${source.version_id} (${source.role})`).join(', ') : 'Ninguna' });
    }
    return rows;
  }
  if (proposal.kind === 'edit') return [{ label: 'Acción', before: null, after: 'Crear revisión editable' }];
  return null;
}

/** Whether «Confirmar» has what it needs: a payload for the browser kinds, a description for the server kinds. */
export function isComplete(proposal: ProjectProposal): boolean {
  if (proposal.confirm_via === 'server') return proposal.changes.length > 0 || proposal.budget_preview !== null;
  return payloadRows(proposal) !== null;
}

