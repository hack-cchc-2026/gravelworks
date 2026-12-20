/**
 * The project package («expediente»): the ZIP with every antecedent of a tender, uploaded once through «Subir planos».
 * The backend inventories it, classifies each member and prepares what the agent can read (Takeoff, study routes of
 * `origin/codex/local-cubicacion`, being integrated in `feat/049-integracion-v7`). These shapes are not in the pinned
 * contract yet: they are isolated here, in `expedienteHttp.ts` and `expedienteMock.ts`, so they can be adjusted in one place.
 */

/** Discipline or kind of a document, as the backend classifies it. */
export type DocumentCategory =
  | 'arquitectura'
  | 'estructura'
  | 'instalaciones'
  | 'plano'
  | 'bases'
  | 'especificaciones'
  | 'itemizado'
  | 'referencia'
  | 'otro';

/** `confirmado`: prepared for the agent. `dudoso` and `pendiente` wait for a person; `descartado` stays out. */
export type DocumentDecision = 'pendiente' | 'confirmado' | 'dudoso' | 'descartado';

/** One member of the ZIP (`AntecedentOut`). `reason` is free text of the server: never shown. */
export type PackageDocument = {
  id: string;
  /** Path inside the ZIP. */
  path: string;
  byte_size: number;
  suggested_category: DocumentCategory;
  category: DocumentCategory | null;
  decision: DocumentDecision;
  reason: string | null;
  /** The plan the document became (a cubicación source), when it is one. */
  source_file_id: string | null;
};

/** One uploaded ZIP (`ArchiveOut`). The same bytes uploaded again give the same archive. */
export type PackageArchive = {
  id: string;
  filename: string;
  sha256: string;
  byte_size: number;
  created_at: string;
  documents: PackageDocument[];
};

/** Why the preparation left a member out. Chosen on the client: the server's `reason` goes to the console only. */
export type UnavailableKind = 'unsupported_format' | 'item_list_failed' | 'several_item_lists';

export type PreparedArchive = {
  archive_id: string;
  filename: string;
  file_count: number;
  /** Partidas imported from the one XLSX item list, or null when there was none (or several). */
  item_count: number | null;
  source_ids: string[];
  document_ids: string[];
  unavailable: { path: string; kind: UnavailableKind }[];
};

export interface ExpedienteApi {
  /** Uploads the ZIP and prepares it in one action, with no confirmation per file. */
  prepareArchive(projectId: string, file: File): Promise<PreparedArchive>;
  /** Every package of the project with its members, as the backend keeps them (also after a reload). */
  listArchives(projectId: string): Promise<PackageArchive[]>;
  /** How many partidas the study has (the imported item list). */
  countItems(projectId: string): Promise<number>;
}

/** Plans the agent reads as drawings (`PLAN_TYPES` of the backend). */
export const PLAN_CATEGORIES: ReadonlySet<DocumentCategory> = new Set(['arquitectura', 'estructura', 'instalaciones', 'plano']);

/** Extensions the agent reads as text documents, without a sheet (`document_ids`). */
export const TEXT_DOCUMENT = /\.(dxf|docx|txt|md|json|csv)$/i;

/** The category that counts: the person's (or the preparation's) when there is one, else the suggestion. */
export const categoryOf = (doc: PackageDocument): DocumentCategory => doc.category ?? doc.suggested_category;

/**
 * Maps the server's `{ path, reason }` to a kind by its shape, not its wording: the prototype reports several item
 * lists under the path `itemizados`, and a failed import under the XLSX path (an XLSX that is not the item list is
 * reported as an unsupported format, so the reason tells them apart). The raw reason goes to the console only.
 */
export function toUnavailable(raw: { path: string; reason?: unknown }): PreparedArchive['unavailable'][number] {
  const reason = typeof raw.reason === 'string' ? raw.reason : '';
  if (reason) console.info('[expediente] unavailable', raw.path, reason);
  if (raw.path === 'itemizados') return { path: raw.path, kind: 'several_item_lists' };
  if (/\.xlsx$/i.test(raw.path) && /itemizado/i.test(reason)) return { path: raw.path, kind: 'item_list_failed' };
  return { path: raw.path, kind: 'unsupported_format' };
}
