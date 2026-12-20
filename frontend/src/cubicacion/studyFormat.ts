import { ApiError, errorMessage } from '../api';
import type { PublicationOutcome, RevisionOut, StudyApproval, StudyInclusion } from '../api/estudio';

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
  published: 'Propuestas',
  unchanged: 'Sin cambios',
  held_human_revision: 'Retenidas por una revisión profesional',
  unmatched_code: 'Códigos fuera del itemizado',
  rejected_unit: 'Unidad distinta',
  rejected_inconsistent: 'Fórmula inconsistente',
  not_delivered: 'No entregadas',
};

/** What «Pedir información» sends: the contract has no such approval, so it is a return with this reason. */
export const REQUEST_INFO_PREFIX = 'Pide información: ';

/** The messages of the study, chosen by code; the server's text goes to the console only. */
export function studyErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.message) console.info('[estudio]', error.code, error.message);
    if (error.code === 'study_revision_changed')
      return 'Otra persona cambió esta partida mientras la revisabas. Cargamos su versión vigente: revísala y vuelve a decidir.';
    if (error.code === 'invalid_study') return 'El estudio no aceptó la decisión. Para aprobar, la partida necesita una cantidad en el estudio.';
    if (error.code === 'publication_unavailable') return 'La publicación en el estudio todavía no está disponible.';
  }
  return errorMessage(error);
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
