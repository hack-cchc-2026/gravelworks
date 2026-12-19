// @vitest-environment node
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer, request, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createLocalPackHandler, localPackPlugin, resolvePackFile } from './localPack.ts';

let dir: string;
let outside: string;
let server: Server;
let base: string;

beforeAll(async () => {
  const parent = await mkdtemp(path.join(tmpdir(), 'gw-pack-test-'));
  dir = path.join(parent, 'pack');
  outside = path.join(parent, 'secret.txt');
  await mkdir(path.join(dir, 'images'), { recursive: true });
  await writeFile(path.join(dir, 'manifest.json'), JSON.stringify({ projects: [] }));
  await writeFile(path.join(dir, 'images', 'a.jpg'), 'jpeg-bytes');
  await writeFile(outside, 'must never be served');
  const handler = createLocalPackHandler(dir);
  server = createServer((req, res) =>
    handler(req, res, () => {
      res.statusCode = 200;
      res.end('next');
    }),
  );
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  await new Promise((resolve) => server.close(resolve));
  await rm(path.dirname(dir), { recursive: true, force: true });
});

const get = (url: string, init?: RequestInit) => fetch(base + url, init);

describe('local pack plugin: registration', () => {
  it('is inactive without a folder, in build, or with a blank folder', () => {
    expect(localPackPlugin('serve', undefined)).toBeNull();
    expect(localPackPlugin('serve', '   ')).toBeNull();
    expect(localPackPlugin('build', dir)).toBeNull();
  });

  it('is a dev-server-only plugin when serving with a folder', () => {
    const plugin = localPackPlugin('serve', dir);
    expect(plugin).toMatchObject({ name: 'gw-local-pack', apply: 'serve' });
    expect(plugin).not.toHaveProperty('buildStart');
    expect(plugin).not.toHaveProperty('generateBundle');
    expect(plugin).not.toHaveProperty('configurePreviewServer');
  });
});

describe('local pack plugin: serving', () => {
  it('serves the manifest and an image', async () => {
    const manifest = await get('/__local-pack/manifest.json');
    expect(manifest.status).toBe(200);
    expect(manifest.headers.get('content-type')).toContain('application/json');
    expect(await manifest.json()).toEqual({ projects: [] });

    const image = await get('/__local-pack/images/a.jpg?t=1');
    expect(image.status).toBe(200);
    expect(image.headers.get('content-type')).toBe('image/jpeg');
    expect(await image.text()).toBe('jpeg-bytes');
  });

  it('answers 404 for a file that does not exist', async () => {
    expect((await get('/__local-pack/images/missing.jpg')).status).toBe(404);
    expect((await get('/__local-pack/other.json')).status).toBe(404);
    expect((await get('/__local-pack/images/')).status).toBe(404);
  });

  it.each([
    '/__local-pack/../secret.txt',
    '/__local-pack/images/../../secret.txt',
    '/__local-pack/images/..%2F..%2Fsecret.txt',
    '/__local-pack/images/%2e%2e/%2e%2e/secret.txt',
    '/__local-pack/images/..%5C..%5Csecret.txt',
    '/__local-pack/images//etc/passwd',
    '/__local-pack/images/C:%5CWindows%5Cwin.ini',
    '/__local-pack//secret.txt',
    '/__local-pack/images/%00.jpg',
    '/__local-pack/images/%E0%A4%A',
  ])('answers 404 outside the folder: %s', async (url) => {
    // Raw request: `fetch` would normalise the `..` segments before sending them.
    const { status, body } = await new Promise<{ status: number; body: string }>((resolve, reject) => {
      const req = request({ host: '127.0.0.1', port: Number(new URL(base).port), path: url }, (res) => {
        let text = '';
        res.on('data', (chunk) => (text += chunk));
        res.on('end', () => resolve({ status: res.statusCode ?? 0, body: text }));
      });
      req.on('error', reject);
      req.end();
    });
    expect(status).toBe(404);
    expect(body).not.toContain('must never be served');
  });

  it('only reads: other methods are 404, HEAD has no body, and other URLs pass through', async () => {
    expect((await get('/__local-pack/manifest.json', { method: 'POST' })).status).toBe(404);
    const head = await get('/__local-pack/images/a.jpg', { method: 'HEAD' });
    expect(head.status).toBe(200);
    expect(await head.text()).toBe('');
    expect(await (await get('/index.html')).text()).toBe('next');
  });

  it('maps only the manifest and plain names under images/', () => {
    expect(resolvePackFile(dir, 'manifest.json')).toBe(path.join(dir, 'manifest.json'));
    expect(resolvePackFile(dir, 'images/a.jpg')).toBe(path.join(dir, 'images', 'a.jpg'));
    expect(resolvePackFile(dir, '../secret.txt')).toBeNull();
    expect(resolvePackFile(dir, 'images/..')).toBeNull();
    expect(resolvePackFile(dir, 'images/a/b.jpg')).toBeNull();
    expect(resolvePackFile(dir, 'images/%2e%2e')).toBeNull();
  });
});
