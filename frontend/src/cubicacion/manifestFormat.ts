import type { DocState, LiveManifest, ManifestDocument } from '../api/cubicacion';
import type { DocumentCategory } from '../api/expediente';
import { CATEGORY_LABEL } from './packagePlan';

/** How each state of a document of the manifest (contract 03 v1.2) reads. The server's `reason` is never shown. */
export const DOC_STATE_LABEL: Record<DocState, string> = {
  queued: 'En cola',
  preparing: 'Preparando',
  ready: 'Listo',
  failed: 'Con error',
  unsupported: 'Formato no admitido',
  needs_review: 'Por revisar',
  excluded: 'Descartado',
};

export const DOC_STATE_TONE: Record<DocState, string> = {
  queued: 'gw-badge',
  preparing: 'gw-badge',
  ready: 'gw-badge--success',
  failed: 'gw-badge--danger',
  unsupported: 'gw-badge--outline',
  needs_review: 'gw-badge--warning',
  excluded: 'gw-badge--outline',
};

const DOC_STATE_REASON: Record<Exclude<DocState, 'ready'>, string> = {
  queued: 'Espera su turno para prepararse.',
  preparing: 'Se está preparando; todavía no se puede leer.',
  failed: 'No se pudo preparar. Puedes reintentarlo.',
  unsupported: 'El agente no admite este formato.',
  needs_review: 'Falta revisar su clasificación.',
  excluded: 'Se descartó: no entra ni bloquea.',
};

/** The sentence that says what happens to a document in the next cubicación. */
export function docReason(doc: ManifestDocument): string {
  if (doc.state !== 'ready') return DOC_STATE_REASON[doc.state];
  if (doc.role === 'item_list') return 'Se usa como itemizado del mandante.';
  if (doc.decision !== 'confirmado') return 'No está confirmado: no entra.';
  if (doc.tool === 'leer_cad') return 'Entra como dibujo CAD.';
  if (doc.tool === 'leer_documento') return 'Entra como documento de texto.';
  return doc.role === 'drawing' ? 'Entra como plano.' : 'Entra como documento.';
}

/** «3 de 5 hojas listas», only when the document has several pages or some failed. */
export function pagesText(doc: ManifestDocument): string | null {
  const pages = doc.pages;
  if (!pages || (pages.total <= 1 && pages.failed === 0)) return null;
  const failed = pages.failed > 0 ? `, ${pages.failed} con error` : '';
  return `${pages.ready} de ${pages.total} hojas listas${failed}`;
}

/** The discipline or category of a document, as the person reads it. */
export function docKind(doc: ManifestDocument): string {
  const key = (doc.discipline ?? doc.category) as DocumentCategory | null;
  if (key && Object.hasOwn(CATEGORY_LABEL, key)) return CATEGORY_LABEL[key];
  return doc.format ? doc.format.toUpperCase() : 'Archivo';
}

/** Documents that stop a cubicación until a person decides a partial scope (`failed`, `unsupported`, `needs_review`). */
export const needsDecision = (doc: ManifestDocument): boolean => doc.state === 'failed' || doc.state === 'unsupported' || doc.state === 'needs_review';

/** Ready documents the agent will read (the item list is counted apart). */
export const readableDocs = (manifest: LiveManifest): ManifestDocument[] =>
  manifest.documents.filter((doc) => doc.state === 'ready' && doc.role !== 'item_list' && doc.decision === 'confirmado');

export const preparingDocs = (manifest: LiveManifest): ManifestDocument[] => manifest.documents.filter((doc) => doc.state === 'queued' || doc.state === 'preparing');

/** The first 7 characters of a hash, like a short git sha. */
export const shortSha = (sha: string): string => sha.slice(0, 7);

export const plural = (count: number, one: string, many: string): string => `${count} ${count === 1 ? one : many}`;
