import { makeBar, type Bar } from './types';
import { isRecord } from './sources/source';

/**
 * What the summary of a project counted the last time it was opened, kept in the browser (`gw:resumen:<projectId>`).
 * The list of projects reads it so each row shows the same numbers as the summary without asking the backend for the
 * sheets and quantities of every project. A project whose summary was never opened has no snapshot: its row shows no
 * bars for these stages, never a made-up share.
 */
export type Snapshot = {
  /** Ready sheets that count (the ones a newer revision did not replace). */
  sheets: number | null;
  medir: Bar | null;
  presupuestar: Bar | null;
  sinPrecio: number | null;
  revisionNueva: number | null;
};

const key = (projectId: string) => `gw:resumen:${projectId}`;

function storage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

const count = (value: unknown): number | null => (typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : null);
const bar = (value: unknown): Bar | null => (isRecord(value) ? makeBar(count(value.done) ?? 0, count(value.total) ?? 0) : null);

export function readSnapshot(projectId: string): Snapshot | null {
  try {
    const raw = storage()?.getItem(key(projectId)) ?? null;
    const data: unknown = raw === null ? null : JSON.parse(raw);
    if (!isRecord(data)) return null;
    return { sheets: count(data.sheets), medir: bar(data.medir), presupuestar: bar(data.presupuestar), sinPrecio: count(data.sinPrecio), revisionNueva: count(data.revisionNueva) };
  } catch {
    return null;
  }
}

/** Saves the snapshot unless it is the one already saved. */
export function saveSnapshot(projectId: string, snapshot: Snapshot): void {
  try {
    const raw = JSON.stringify(snapshot);
    if (storage()?.getItem(key(projectId)) !== raw) storage()?.setItem(key(projectId), raw);
  } catch {
    // The browser refuses to save: the list simply has no bars for this project.
  }
}
