import type { Pendiente, PendienteKind, Target } from './detect';
import type { PendientesState } from './store';

/** A line of the list: a detected pending or an own query, with what the person changed. */
export type Consulta = {
  id: string;
  /** Own queries are written by the person; the rest are detected. */
  kind: PendienteKind | 'propia';
  title: string;
  reason: string;
  detail: string;
  /** The text to send: the edited one, or the proposed one. */
  question: string;
  /** The text proposed by the detector. Empty for an own query. */
  proposed: string;
  edited: boolean;
  resolved: boolean;
  targets: Target[];
};

export type PendientesList = {
  /** To send to the mandante, in order. */
  active: Consulta[];
  /** Marked as resolved, still visible. */
  resolved: Consulta[];
};

/**
 * Detected pendings plus own queries, split by the resolved marks. A pending that is no longer detected is gone
 * (it was fixed in the editor), whatever was saved for it; an own query stays until it is deleted.
 */
export function buildList(detected: readonly Pendiente[], saved: PendientesState): PendientesList {
  const marked = new Set(saved.resolved);
  const all: Consulta[] = [
    ...detected.map((pending): Consulta => {
      const edit = saved.edits[pending.id];
      return {
        id: pending.id,
        kind: pending.kind,
        title: pending.title,
        reason: pending.reason,
        detail: pending.detail,
        question: edit ?? pending.question,
        proposed: pending.question,
        edited: edit !== undefined && edit !== pending.question,
        resolved: marked.has(pending.id),
        targets: pending.targets,
      };
    }),
    ...saved.custom.map(
      (item): Consulta => ({
        id: item.id,
        kind: 'propia',
        title: 'Consulta propia',
        reason: '',
        detail: '',
        question: item.text,
        proposed: '',
        edited: false,
        resolved: marked.has(item.id),
        targets: [],
      }),
    ),
  ];
  return { active: all.filter((item) => !item.resolved), resolved: all.filter((item) => item.resolved) };
}

/** Queries with text, in order. A query the person emptied has nothing to send. */
function sendable(items: readonly Consulta[]): Consulta[] {
  return items.filter((item) => item.question.trim() !== '');
}

/** The numbered text to paste into an email: "1. ...", one blank line between queries. Empty when there is none. */
export function copyText(items: readonly Consulta[]): string {
  return sendable(items)
    .map((item, index) => {
      const [first, ...rest] = item.question.trim().split(/\r?\n/);
      return [`${index + 1}. ${first}`, ...rest.map((line) => `   ${line}`)].join('\n');
    })
    .join('\n\n');
}

export { sendable };
