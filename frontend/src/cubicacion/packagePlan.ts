import type { SelectedSource, SourceRole, SourceVersion } from '../api/cubicacion';
import {
  categoryOf,
  type DocumentCategory,
  type PackageArchive,
  type PackageDocument,
  PLAN_CATEGORIES,
  TEXT_DOCUMENT,
} from '../api/expediente';

/**
 * What happens to each antecedent of the project in a cubicación. Every package member and every loose source gets
 * exactly one entry: nothing is dropped without a reason the person can read.
 */
export type EntryState =
  | 'ready' // a processed plan or document, sent as a source
  | 'text' // a document the agent reads as text (`document_ids`)
  | 'item_list' // the mandante item list: imported as partidas, not a source
  | 'processing'
  | 'failed'
  | 'unsupported'
  | 'doubtful'
  | 'pending_review'
  | 'discarded'
  | 'no_version' // a plan the backend has not turned into a source
  | 'unreadable' // a format the agent cannot read yet
  | 'replaced'; // the same path in a newer package

export type PlanEntry = {
  key: string;
  /** Path inside the ZIP, or the name of a plan uploaded on its own. */
  name: string;
  /** Null for a plan uploaded outside a package. */
  category: DocumentCategory | null;
  /** Revision of the processed version, when the plan has one. */
  revision: string | null;
  /** Filename and date of the package it came from, or null for a loose plan. */
  archive: { id: string; filename: string; created_at: string } | null;
  state: EntryState;
  /** The role it goes with, for a `ready` entry. */
  role?: SourceRole;
};

export type PackagePlan = {
  entries: PlanEntry[];
  sources: SelectedSource[];
  documentIds: string[];
  /** Entries sent to the agent (sources and text documents). */
  included: PlanEntry[];
  /** Entries left out (anything not included and not the item list), each with its state as the reason. */
  excluded: PlanEntry[];
  itemLists: PlanEntry[];
  /** Still being prepared: asking now leaves them out, and the person must say so. */
  processing: number;
};

export const CATEGORY_LABEL: Record<DocumentCategory, string> = {
  arquitectura: 'Arquitectura',
  estructura: 'Estructura',
  instalaciones: 'Instalaciones',
  plano: 'Plano',
  bases: 'Bases',
  especificaciones: 'Especificaciones',
  itemizado: 'Itemizado',
  referencia: 'Referencia CAD',
  otro: 'Otro',
};

export const STATE_LABEL: Record<EntryState, string> = {
  ready: 'Listo',
  text: 'Listo',
  item_list: 'Itemizado',
  processing: 'Procesando',
  failed: 'Con error',
  unsupported: 'Formato no admitido',
  doubtful: 'Dudoso',
  pending_review: 'Sin clasificar',
  discarded: 'Descartado',
  no_version: 'Sin versión procesada',
  unreadable: 'No legible por el agente',
  replaced: 'Reemplazado',
};

/** The sentence that says why an entry is in or out. */
export const STATE_REASON: Record<EntryState, string> = {
  ready: 'Entra como fuente.',
  text: 'Entra como documento de texto.',
  item_list: 'Se usa como itemizado del mandante.',
  processing: 'Se está procesando; todavía no se puede leer.',
  failed: 'No se pudo procesar.',
  unsupported: 'El agente no admite este formato.',
  doubtful: 'Su clasificación es dudosa y falta revisarla.',
  pending_review: 'Todavía no tiene clasificación.',
  discarded: 'Se descartó del paquete.',
  no_version: 'El plano todavía no tiene una versión procesada.',
  unreadable: 'El agente aún no puede leer este formato.',
  replaced: 'Hay una versión más nueva en otro paquete.',
};

export const STATE_TONE: Record<EntryState, string> = {
  ready: 'gw-badge--success',
  text: 'gw-badge--success',
  item_list: 'gw-badge--info',
  processing: 'gw-badge',
  failed: 'gw-badge--danger',
  unsupported: 'gw-badge--outline',
  doubtful: 'gw-badge--warning',
  pending_review: 'gw-badge--warning',
  discarded: 'gw-badge--outline',
  no_version: 'gw-badge--warning',
  unreadable: 'gw-badge--outline',
  replaced: 'gw-badge--outline',
};

const DATE = new Intl.DateTimeFormat('es-CL', { dateStyle: 'medium', timeStyle: 'short' });

/** «Paquete del 19 dic 2026, 21:49»: the version of a package is when it was uploaded. */
export const packageVersion = (createdAt: string): string => {
  const date = new Date(createdAt);
  return Number.isNaN(date.getTime()) ? 'Paquete' : `Paquete del ${DATE.format(date)}`;
};

const isIncluded = (state: EntryState) => state === 'ready' || state === 'text';

/** The role a ready source goes with: a plan as a drawing, anything else as a supporting document when allowed. */
export function roleFor(source: SourceVersion, category: DocumentCategory | null): SourceRole | undefined {
  const allowed = source.allowed_roles;
  if (category === null || PLAN_CATEGORIES.has(category)) return allowed.includes('drawing') ? 'drawing' : allowed[0];
  if (category === 'itemizado' && allowed.includes('item_list')) return 'item_list';
  return allowed.includes('supporting_document') ? 'supporting_document' : allowed[0];
}

function sourceState(source: SourceVersion): EntryState {
  if (source.status === 'ready') return source.allowed_roles.length ? 'ready' : 'unsupported';
  if (source.status === 'processing') return 'processing';
  if (source.status === 'failed') return 'failed';
  return 'unsupported';
}

function documentState(doc: PackageDocument, source: SourceVersion | undefined): EntryState {
  if (doc.decision === 'descartado') return 'discarded';
  if (doc.decision === 'dudoso') return 'doubtful';
  if (doc.decision === 'pendiente') return 'pending_review';
  if (source) return sourceState(source);
  // Linked to a plan the sources list does not show yet: it is still being processed.
  if (doc.source_file_id) return 'processing';
  if (categoryOf(doc) === 'itemizado' && /\.xlsx$/i.test(doc.path)) return 'item_list';
  if (TEXT_DOCUMENT.test(doc.path)) return 'text';
  if (/\.(pdf|jpe?g|png|dwg)$/i.test(doc.path)) return 'no_version';
  return 'unreadable';
}

/**
 * Decides, with no question to the person, what goes to the agent: every ready plan and readable document of the
 * project's packages (the newest copy of each path), plus every ready plan uploaded on its own.
 */
export function planPackage(archives: PackageArchive[], sources: SourceVersion[]): PackagePlan {
  const bySourceId = new Map(sources.map((source) => [source.source_id, source]));
  const linked = new Set<string>();
  const entries: PlanEntry[] = [];
  const sourcesOut: SelectedSource[] = [];
  const documentIds: string[] = [];

  // The backend takes one item list at most: any other goes as a supporting document, or stays out.
  const oneItemList = (source: SourceVersion, role: SourceRole | undefined): SourceRole | undefined => {
    if (role !== 'item_list' || !sourcesOut.some((chosen) => chosen.role === 'item_list')) return role;
    return source.allowed_roles.includes('supporting_document') ? 'supporting_document' : undefined;
  };

  // Newest package first, so a path seen again in an older one reads as replaced.
  const ordered = [...archives].sort((a, b) => b.created_at.localeCompare(a.created_at));
  const seen = new Set<string>();
  for (const archive of ordered) {
    for (const doc of archive.documents) {
      const source = doc.source_file_id ? bySourceId.get(doc.source_file_id) : undefined;
      if (doc.source_file_id) linked.add(doc.source_file_id);
      const category = categoryOf(doc);
      let state: EntryState = seen.has(doc.path) ? 'replaced' : documentState(doc, source);
      seen.add(doc.path);
      const role = state === 'ready' && source ? oneItemList(source, roleFor(source, category)) : undefined;
      if (state === 'ready' && !role) state = 'unsupported';
      entries.push({
        key: doc.id,
        name: doc.path,
        category,
        revision: source?.revision ?? null,
        archive: { id: archive.id, filename: archive.filename, created_at: archive.created_at },
        state,
        ...(role ? { role } : {}),
      });
      if (state === 'ready' && source && role) sourcesOut.push({ version_id: source.version_id, role });
      if (state === 'text') documentIds.push(doc.id);
    }
  }

  for (const source of sources) {
    if (linked.has(source.source_id)) continue;
    let state = sourceState(source);
    const role = state === 'ready' ? oneItemList(source, roleFor(source, null)) : undefined;
    if (state === 'ready' && !role) state = 'unsupported';
    entries.push({ key: source.version_id, name: source.name, category: null, revision: source.revision, archive: null, state, ...(role ? { role } : {}) });
    if (role) sourcesOut.push({ version_id: source.version_id, role });
  }

  return {
    entries,
    sources: sourcesOut,
    documentIds,
    included: entries.filter((entry) => isIncluded(entry.state)),
    excluded: entries.filter((entry) => !isIncluded(entry.state) && entry.state !== 'item_list'),
    itemLists: entries.filter((entry) => entry.state === 'item_list'),
    processing: entries.filter((entry) => entry.state === 'processing').length,
  };
}
