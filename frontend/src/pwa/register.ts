/**
 * Registers the service worker (public/sw.js) and tells the app when a new version is waiting.
 *
 * Only in a production build: in `vite dev` there is no worker, so nothing is cached while developing. A new version
 * never takes over by itself: it waits until the person presses «Recargar» (`applyUpdate`).
 */

export const SW_URL = '/sw.js';
/** How often an open tab asks the server whether there is a new sw.js. */
export const UPDATE_CHECK_MS = 60 * 60 * 1000;

type Listener = () => void;

let waitingWorker: ServiceWorker | null = null;
let updateReady = false;
const listeners = new Set<Listener>();

function emit() {
  listeners.forEach((listener) => listener());
}

/** For `useSyncExternalStore`. */
export function subscribeUpdate(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function isUpdateReady(): boolean {
  return updateReady;
}

function markUpdateReady(worker: ServiceWorker) {
  waitingWorker = worker;
  updateReady = true;
  emit();
}

/** Forgets the state. Tests only. */
export function resetUpdateState() {
  waitingWorker = null;
  updateReady = false;
  emit();
}

export type RegisterOptions = {
  /** Defaults to «this is a production build». */
  enabled?: boolean;
  container?: ServiceWorkerContainer;
  checkEveryMs?: number;
};

/** Registers the worker once the page has loaded. Returns the registration, or null when there is no worker to register. */
export async function registerServiceWorker(options: RegisterOptions = {}): Promise<ServiceWorkerRegistration | null> {
  const enabled = options.enabled ?? import.meta.env.PROD;
  const container = options.container ?? (typeof navigator !== 'undefined' ? navigator.serviceWorker : undefined);
  if (!enabled || !container) return null;

  if (document.readyState !== 'complete') await new Promise<void>((resolve) => window.addEventListener('load', () => resolve(), { once: true }));
  let registration: ServiceWorkerRegistration;
  try {
    registration = await container.register(SW_URL, { scope: '/' });
  } catch {
    // Without a worker the app works the same, only not offline.
    return null;
  }

  // The first install has no controller yet: that is not «a new version», so no notice.
  if (registration.waiting && container.controller) markUpdateReady(registration.waiting);
  registration.addEventListener('updatefound', () => {
    const installing = registration.installing;
    if (!installing) return;
    installing.addEventListener('statechange', () => {
      if (installing.state === 'installed' && container.controller) markUpdateReady(installing);
    });
  });

  const every = options.checkEveryMs ?? UPDATE_CHECK_MS;
  if (every > 0) setInterval(() => void registration.update().catch(() => {}), every);
  return registration;
}

/**
 * Switches to the waiting version and reloads once it controls the page. With nothing waiting it just reloads.
 * `container` and `reload` are there for tests.
 */
export function applyUpdate(
  container: ServiceWorkerContainer | undefined = typeof navigator !== 'undefined' ? navigator.serviceWorker : undefined,
  reload: () => void = () => window.location.reload(),
) {
  if (!container || !waitingWorker) {
    reload();
    return;
  }
  container.addEventListener('controllerchange', reload, { once: true });
  waitingWorker.postMessage({ type: 'SKIP_WAITING' });
}
