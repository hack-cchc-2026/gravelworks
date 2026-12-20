import { ApiError, errorMessage } from '../api';
import type { PublicationOutcome, PublicationStatus, RejectionReason, RevisionOut, StudyApproval, StudyInclusion } from '../api/estudio';

export const APPROVAL_LABEL: Record<StudyApproval, string> = {
  pendiente: 'Sin aprobar',
  aprobado: 'Aprobada',
  devuelto: 'Devuelta',
};

export const APPROVAL_TONE: Record<StudyApproval, string> = {
  pendiente: 'gw-badge--outline',
  aprobado: 'gw-badge--success',
  devuelto: 'gw-badge--danger',
};

export const INCLUSION_LABEL: Record<StudyInclusion, string> = {
  pendiente: 'Inclusión pendiente',
  incluido: 'Incluida',
  excluido: 'Excluida',
  no_considerado: 'No considerada',
};

export const INCLUSION_TONE: Record<StudyInclusion, string> = {
  pendiente: 'gw-badge--outline',
  incluido: 'gw-badge--info',
  excluido: 'gw-badge--outline',
  no_considerado: 'gw-badge--outline',
};

export const METHOD_LABEL: Record<RevisionOut['method'], string> = {
  importacion: 'Itemizado importado',
  cubicacion: 'Revisión profesional',
  decision: 'Decisión',
  propuesta: 'Propuesta del agente',
};

export const PUBLICATION_OUTCOME_LABEL: Record<PublicationOutcome, string> = {
  proposed: 'Propuestas',
  unchanged: 'Sin cambios',
  held_human_revision: 'Retenidas por una revisión profesional',
  rejected: 'Rechazadas',
  not_delivered: 'No entregadas',
};

export const PUBLICATION_STATUS_LABEL: Record<PublicationStatus, string> = {
  published: 'Publicada',
  blocked_quality: 'Bloqueada por calidad',
  failed: 'Falló',
};

export const PUBLICATION_STATUS_TONE: Record<PublicationStatus, string> = {
  published: 'gw-badge--success',
  blocked_quality: 'gw-badge--warning',
  failed: 'gw-badge--danger',
};

export const REJECTION_LABEL: Record<RejectionReason, string> = {
  unit_mismatch: 'Unidad distinta a la del itemizado',
  missing_evidence: 'Sin evidencia',
  zero_without_evidence: 'Cantidad cero sin evidencia',
  unknown_code: 'Código fuera del itemizado',
  duplicate_code: 'Código repetido',
  inconsistent_formula: 'Fórmula inconsistente',
  invalid_quantity: 'Cantidad no válida',
  proposed_item_list: 'Partidas propuestas por el agente, no del itemizado',
};

/** The reason of a rejection, by its code: anything the contract does not list reads as «otro motivo». */
export const rejectionLabel = (reason: string | null | undefined): string =>
  reason && Object.hasOwn(REJECTION_LABEL, reason) ? REJECTION_LABEL[reason as RejectionReason] : 'Otro motivo';

/**
 * The counts of a publication as rows to show: outcomes first, in the contract's order, then each rejection reason
 * (`rejected_<reason>`). Keys it does not know still show, as «otro motivo», so nothing is hidden.
 */
export function publicationCounts(counts: Record<string, number>): { key: string; label: string; count: number }[] {
  const rows: { key: string; label: string; count: number }[] = [];
  for (const outcome of ['proposed', 'unchanged', 'held_human_revision', 'not_delivered'] as const) {
    if (counts[outcome]) rows.push({ key: outcome, label: PUBLICATION_OUTCOME_LABEL[outcome], count: counts[outcome] });
  }
  for (const [key, count] of Object.entries(counts)) {
    if (!count || !key.startsWith('rejected')) continue;
    const reason = key.startsWith('rejected_') ? key.slice('rejected_'.length) : null;
    rows.push({ key, label: `Rechazadas: ${rejectionLabel(reason).toLowerCase()}`, count });
  }
  return rows;
}

/** What «Pedir información» sends: the contract has no such approval, so it is a return with this reason. */
export const REQUEST_INFO_PREFIX = 'Pide información: ';

/** The messages of the study, chosen by code; the server's text goes to the console only. */
export function studyErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.message) console.info('[estudio]', error.code, error.message);
    if (error.code === 'study_revision_changed')
      return 'Otra persona cambió esta partida mientras la revisabas. Cargamos su versión vigente: revísala y vuelve a decidir.';
    if (error.code === 'invalid_study') return 'El estudio no aceptó la decisión. Para aprobar, la partida necesita una cantidad en el estudio.';
  }
  return errorMessage(error);
}

/** The messages of publishing and adopting, chosen by code (contract 04 §Publicación). */
export function publicationErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.message) console.info('[publicacion]', error.code, error.message);
    switch (error.code) {
      case 'revision_not_completed':
        return 'Solo se puede publicar una revisión completa.';
      case 'study_not_imported':
        return 'El estudio todavía no tiene el itemizado importado: no hay partidas donde publicar.';
      case 'publication_superseded':
        return 'Ya se publicó en el estudio una revisión más nueva; esta no se puede publicar encima.';
      case 'study_revision_changed':
        return 'Las partidas del estudio cambiaron mientras se publicaba o adoptaba. Cargamos su versión vigente: vuelve a intentarlo.';
      case 'proposal_already_adopted':
        return 'Esa propuesta ya se adoptó.';
    }
  }
  return studyErrorMessage(error);
}

const REVIEWER_KEY = 'gw-study-reviewer';

/** The reviewer name the person typed last, in this browser (the app has no user profile of its own). */
export function savedReviewer(): string {
  try {
    return localStorage.getItem(REVIEWER_KEY) ?? '';
  } catch {
    return '';
  }
}

export function saveReviewer(name: string): void {
  try {
    localStorage.setItem(REVIEWER_KEY, name);
  } catch {
    // Private mode: the name is asked again next time.
  }
}
