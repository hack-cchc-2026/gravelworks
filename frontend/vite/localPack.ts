/**
 * Dev-only Vite plugin that serves a "local pack" (a folder OUTSIDE the repository
 * with `manifest.json` and an `images/` folder) so `npm run dev:mock:local` can show
 * extra sample projects whose drawings must never be committed or built.
 *
 * It only exists while the dev server runs (`command === 'serve'`) and a folder was
 * given. In `vite build` it is never registered, and nothing is copied to `public/`.
 */
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import path from 'node:path';
import type { Plugin } from 'vite';

export const LOCAL_PACK_PREFIX = '/__local-pack/';

const CONTENT_TYPES: Record<string, string> = {
  '.json': 'application/json; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
};

/**
 * Maps the part of the URL after the prefix to a file inside `dir`, or `null`.
 * Only `manifest.json` and a single file name under `images/` are allowed, so no
 * `..`, no separators and no absolute paths can reach outside the folder.
 */
export function resolvePackFile(dir: string, relative: string): string | null {
  let decoded: string;
  try {
    decoded = decodeURIComponent(relative);
  } catch {
    return null;
  }
  if (decoded.includes('\0')) return null;
  const root = path.resolve(dir);
  let target: string;
  if (decoded === 'manifest.json') {
    target = path.join(root, 'manifest.json');
  } else if (decoded.startsWith('images/')) {
    const name = decoded.slice('images/'.length);
    if (!name || /[\\/]/.test(name) || name === '.' || name === '..' || path.isAbsolute(name)) return null;
    target = path.join(root, 'images', name);
  } else {
    return null;
  }
  const inside = path.relative(root, target);
  if (!inside || inside.startsWith('..') || path.isAbsolute(inside)) return null;
  return target;
}

type Next = (error?: unknown) => void;

function notFound(res: ServerResponse) {
  res.statusCode = 404;
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.end('Not found');
}

/** Connect-style middleware; it lets any URL outside the prefix pass through. */
export function createLocalPackHandler(dir: string) {
  return async (req: IncomingMessage, res: ServerResponse, next: Next) => {
    const url = req.url ?? '';
    if (!url.startsWith(LOCAL_PACK_PREFIX)) return next();
    if (req.method !== 'GET' && req.method !== 'HEAD') return notFound(res);

    const file = resolvePackFile(dir, url.slice(LOCAL_PACK_PREFIX.length).split(/[?#]/)[0]);
    if (!file) return notFound(res);
    try {
      const info = await stat(file);
      if (!info.isFile()) return notFound(res);
      res.statusCode = 200;
      res.setHeader('Content-Type', CONTENT_TYPES[path.extname(file).toLowerCase()] ?? 'application/octet-stream');
      res.setHeader('Content-Length', info.size);
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      if (req.method === 'HEAD') return res.end();
      const stream = createReadStream(file);
      stream.on('error', () => res.destroy());
      stream.pipe(res);
    } catch {
      notFound(res);
    }
  };
}

/** `null` (no plugin) unless this is the dev server and a folder was given. */
export function localPackPlugin(command: 'serve' | 'build', dir: string | undefined): Plugin | null {
  if (command !== 'serve' || !dir?.trim()) return null;
  const handler = createLocalPackHandler(path.resolve(dir.trim()));
  return {
    name: 'gw-local-pack',
    apply: 'serve',
    // Only `configureServer` (the dev server): `vite preview` never serves the pack.
    configureServer(server) {
      server.middlewares.use(handler);
    },
  };
}
