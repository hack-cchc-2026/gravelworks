/**
 * After a deploy the files of the old version are gone, so an open tab that loads a screen for the first time gets
 * «Failed to fetch dynamically imported module». The cure is loading the new version: one reload, at most once a
 * minute, so a file that is really missing does not reload the page forever.
 */

const KEY = 'gw:chunk-reload-at';
const MIN_GAP_MS = 60_000;

const PATTERNS = [
  'failed to fetch dynamically imported module',
  'error loading dynamically imported module',
  'importing a module script failed',
  'unable to preload css',
  'chunkloaderror',
  'loading chunk',
];

export function isChunkLoadError(error: unknown): boolean {
  if (error === null || error === undefined) return false;
  const text = error instanceof Error ? `${error.name} ${error.message}` : typeof error === 'string' ? error : '';
  const lower = text.toLowerCase();
  return PATTERNS.some((pattern) => lower.includes(pattern));
}

/** Reloads the page unless it already did in the last minute. Returns whether it reloads. */
export function reloadForNewVersion(now = Date.now(), reload: () => void = () => window.location.reload()): boolean {
  let last = 0;
  try {
    last = Number(sessionStorage.getItem(KEY)) || 0;
  } catch {
    // Without sessionStorage there is no guard against a loop, so do not reload by itself.
    return false;
  }
  if (now - last < MIN_GAP_MS) return false;
  try {
    sessionStorage.setItem(KEY, String(now));
  } catch {
    return false;
  }
  reload();
  return true;
}

/** Vite fires `vite:preloadError` when a lazy screen of an older build cannot load: reload instead of failing. */
export function listenForStaleChunks(target: Window = window) {
  target.addEventListener('vite:preloadError', (event) => {
    if (reloadForNewVersion()) event.preventDefault();
  });
}
