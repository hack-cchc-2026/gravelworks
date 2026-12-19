/**
 * What every reader of the summary looks like. A source reads what one module of the project saved and gives it back
 * already cleaned. `null` is «this module has nothing for the project» (it is not there, or nothing was saved): the
 * blocks that need it do not show. An empty module is not `null`: it is a module with nothing in it yet.
 *
 * Each module keeps its own reader in its own small file, so connecting a module that is not in `dev` yet is a change of
 * one file, and nothing about it leaks into the blocks.
 */
export interface ResumenSource<T> {
  readonly id: string;
  read(projectId: string): T | null;
}

export const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
export const asText = (value: unknown): string => (typeof value === 'string' ? value : '');
export const asArray = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

function safeLocalStorage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

/** The JSON a module saved under `<prefix>:<projectId>`, or `null` when there is none or it does not parse. */
export function readSaved(prefix: string, projectId: string, storage: Storage | null = safeLocalStorage()): unknown {
  try {
    const raw = storage?.getItem(`${prefix}:${projectId}`) ?? null;
    return raw === null ? null : (JSON.parse(raw) as unknown);
  } catch {
    return null;
  }
}

/** A source over a `localStorage` key: reads the saved JSON and keeps what `parse` accepts. */
export function savedSource<T>(id: string, prefix: string, parse: (data: unknown) => T | null): ResumenSource<T> {
  return { id, read: (projectId) => parse(readSaved(prefix, projectId)) };
}
