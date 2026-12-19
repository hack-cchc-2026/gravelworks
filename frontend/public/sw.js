/*
 * GravelWorks service worker, written by hand (no library).
 *
 * `__GW_VERSION__` is replaced at build time by vite/swManifest.ts with a hash of the files of the shell, so every
 * build that changes the app also changes the bytes of this file and the browser installs it as a new version.
 * The list of files to keep comes from /sw-manifest.json, written by the same plugin.
 *
 *  - Navigation: network first; with no network, the cached index (the app is a single page).
 *  - Files with hash (/assets/*) and the rest of the shell: cache first.
 *  - /api/*, /cad/* and the images of the sheets (they are under /api): never cached, always the network. With no
 *    network the answer is a clear 503, not a stale page.
 *  - A new version waits: it takes over only when the page asks for it (message SKIP_WAITING), so nothing reloads alone.
 */
const VERSION = '__GW_VERSION__';
const CACHE = `gw-${VERSION}`;
const NETWORK_ONLY = ['/api/', '/cad/', '/__local-pack/'];

self.addEventListener('install', (event) => {
  event.waitUntil(precache());
});

async function precache() {
  const response = await fetch(`/sw-manifest.json?v=${encodeURIComponent(VERSION)}`, { cache: 'no-store' });
  if (!response.ok) throw new Error(`sw-manifest.json answered ${response.status}`);
  const manifest = await response.json();
  // A stale copy of the list (CDN, proxy) must not install a shell that does not match this worker.
  if (manifest.version !== VERSION) throw new Error('sw-manifest.json is from another build');
  const cache = await caches.open(CACHE);
  await cache.addAll(manifest.files.map((file) => new Request(file, { cache: 'reload' })));
}

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(names.filter((name) => name.startsWith('gw-') && name !== CACHE).map((name) => caches.delete(name)));
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') void self.skipWaiting();
});

function offlineResponse() {
  return new Response(
    JSON.stringify({ code: 'offline', message: 'Sin conexión. Esto necesita la red; vuelve a intentarlo cuando se recupere.', details: {} }),
    { status: 503, statusText: 'Offline', headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } },
  );
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (NETWORK_ONLY.some((prefix) => url.pathname.startsWith(prefix))) {
    event.respondWith(fetch(request).catch(offlineResponse));
    return;
  }
  if (request.mode === 'navigate') {
    event.respondWith(navigate(request));
    return;
  }
  if (url.pathname.startsWith('/assets/') || url.pathname.startsWith('/icons/') || url.pathname === '/favicon.svg') {
    event.respondWith(cacheFirst(request));
  }
});

async function navigate(request) {
  try {
    const response = await fetch(request);
    // The server being down (502 to 504) is the same as having no network: the shell still opens.
    if (response.status < 502 || response.status > 504) return response;
  } catch {
    // fall through to the cached shell
  }
  const cache = await caches.open(CACHE);
  return (await cache.match('/index.html')) ?? offlineResponse();
}

async function cacheFirst(request) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(request);
  if (hit) return hit;
  try {
    const response = await fetch(request);
    // Lazy chunks (the 3D view, the editor) are kept the first time they are used.
    if (response.ok) void cache.put(request, response.clone());
    return response;
  } catch {
    return offlineResponse();
  }
}
