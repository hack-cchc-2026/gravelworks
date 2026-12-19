import { afterEach, describe, expect, it, vi } from 'vitest';
import { applyUpdate, isUpdateReady, registerServiceWorker, resetUpdateState, SW_URL } from './register';

type Listener = (event?: unknown) => void;

function fakeWorker(state = 'installed') {
  const listeners: Record<string, Listener[]> = {};
  return {
    state,
    postMessage: vi.fn(),
    addEventListener: (type: string, fn: Listener) => void (listeners[type] ??= []).push(fn),
    fire: (type: string) => listeners[type]?.forEach((fn) => fn()),
  };
}

function fakeContainer(options: { controller?: boolean; waiting?: ReturnType<typeof fakeWorker> | null } = {}) {
  const regListeners: Record<string, Listener[]> = {};
  const registration = {
    waiting: options.waiting ?? null,
    installing: null as ReturnType<typeof fakeWorker> | null,
    update: vi.fn(() => Promise.resolve()),
    addEventListener: (type: string, fn: Listener) => void (regListeners[type] ??= []).push(fn),
  };
  const containerListeners: Record<string, Listener[]> = {};
  const container = {
    controller: options.controller ? {} : null,
    register: vi.fn(() => Promise.resolve(registration)),
    addEventListener: (type: string, fn: Listener) => void (containerListeners[type] ??= []).push(fn),
  };
  return {
    container: container as unknown as ServiceWorkerContainer,
    raw: container,
    registration,
    foundUpdate(worker: ReturnType<typeof fakeWorker>) {
      registration.installing = worker;
      regListeners.updatefound?.forEach((fn) => fn());
    },
    fireContainer: (type: string) => containerListeners[type]?.forEach((fn) => fn()),
  };
}

afterEach(() => resetUpdateState());

describe('registerServiceWorker', () => {
  it('does not register a worker when it is not enabled (vite dev)', async () => {
    const { container, raw } = fakeContainer();
    await expect(registerServiceWorker({ enabled: false, container })).resolves.toBeNull();
    expect(raw.register).not.toHaveBeenCalled();
  });

  it('does not register in the test build either, which is not production', async () => {
    const { raw } = fakeContainer();
    await expect(registerServiceWorker({ container: raw as unknown as ServiceWorkerContainer })).resolves.toBeNull();
    expect(raw.register).not.toHaveBeenCalled();
  });

  it('does nothing in a browser without service workers', async () => {
    vi.stubGlobal('navigator', {});
    try {
      await expect(registerServiceWorker({ enabled: true })).resolves.toBeNull();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('registers /sw.js at the root when it is enabled', async () => {
    const { container, raw, registration } = fakeContainer();
    await expect(registerServiceWorker({ enabled: true, container, checkEveryMs: 0 })).resolves.toBe(registration);
    expect(raw.register).toHaveBeenCalledWith(SW_URL, { scope: '/' });
    expect(isUpdateReady()).toBe(false);
  });

  it('survives a registration that fails', async () => {
    const { container, raw } = fakeContainer();
    raw.register.mockRejectedValueOnce(new Error('blocked'));
    await expect(registerServiceWorker({ enabled: true, container, checkEveryMs: 0 })).resolves.toBeNull();
  });

  it('warns when a new version finishes installing while the old one controls the page', async () => {
    const harness = fakeContainer({ controller: true });
    await registerServiceWorker({ enabled: true, container: harness.container, checkEveryMs: 0 });
    const worker = fakeWorker('installing');
    harness.foundUpdate(worker);
    expect(isUpdateReady()).toBe(false);
    worker.state = 'installed';
    worker.fire('statechange');
    expect(isUpdateReady()).toBe(true);
  });

  it('warns about a version that was already waiting when the page opened', async () => {
    const { container } = fakeContainer({ controller: true, waiting: fakeWorker() });
    await registerServiceWorker({ enabled: true, container, checkEveryMs: 0 });
    expect(isUpdateReady()).toBe(true);
  });

  it('does not call the first install a new version', async () => {
    const harness = fakeContainer({ controller: false });
    await registerServiceWorker({ enabled: true, container: harness.container, checkEveryMs: 0 });
    const worker = fakeWorker('installing');
    harness.foundUpdate(worker);
    worker.state = 'installed';
    worker.fire('statechange');
    expect(isUpdateReady()).toBe(false);
  });
});

describe('applyUpdate', () => {
  it('asks the waiting worker to take over and reloads only when it controls the page', async () => {
    const waiting = fakeWorker();
    const harness = fakeContainer({ controller: true, waiting });
    await registerServiceWorker({ enabled: true, container: harness.container, checkEveryMs: 0 });
    const reload = vi.fn();
    applyUpdate(harness.container, reload);
    expect(waiting.postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' });
    expect(reload).not.toHaveBeenCalled();
    harness.fireContainer('controllerchange');
    expect(reload).toHaveBeenCalledOnce();
  });

  it('just reloads when nothing is waiting', () => {
    const reload = vi.fn();
    applyUpdate(fakeContainer().container, reload);
    expect(reload).toHaveBeenCalledOnce();
  });
});
