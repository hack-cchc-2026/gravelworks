// @vitest-environment node
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  buildManifest,
  type BundleLike,
  shellFilesFromBundle,
  stampServiceWorker,
  SW_MANIFEST_FILE,
  SW_VERSION_PLACEHOLDER,
  swManifestPlugin,
  writeServiceWorkerFiles,
} from './swManifest.ts';

const bundle: BundleLike = {
  'index.html': { type: 'asset', fileName: 'index.html' },
  'assets/index-aaa.js': {
    type: 'chunk',
    fileName: 'assets/index-aaa.js',
    isEntry: true,
    imports: ['assets/react-bbb.js'],
    viteMetadata: { importedCss: new Set(['assets/index-ccc.css']), importedAssets: new Set(['assets/inter-ddd.woff2']) },
  },
  'assets/react-bbb.js': { type: 'chunk', fileName: 'assets/react-bbb.js', imports: [] },
  // Reached only with import(): lazy, so it is not part of the shell.
  'assets/vista3d-eee.js': { type: 'chunk', fileName: 'assets/vista3d-eee.js', imports: ['assets/react-bbb.js'] },
  'assets/map.js.map': { type: 'asset', fileName: 'assets/map.js.map' },
};

const dirs: string[] = [];
afterEach(() => dirs.splice(0).forEach((dir) => rmSync(dir, { recursive: true, force: true })));
function outDir(files: Record<string, string>) {
  const dir = mkdtempSync(path.join(tmpdir(), 'gw-sw-'));
  dirs.push(dir);
  for (const [name, content] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    writeFileSync(path.join(dir, name), content);
  }
  return dir;
}

describe('shellFilesFromBundle', () => {
  it('takes the index, the entry chunk, its static imports, its CSS and fonts, and leaves lazy chunks out', () => {
    expect(shellFilesFromBundle(bundle)).toEqual([
      'assets/index-aaa.js',
      'assets/index-ccc.css',
      'assets/inter-ddd.woff2',
      'assets/react-bbb.js',
      'index.html',
    ]);
  });

  it('keeps the index even when there is no entry', () => {
    expect(shellFilesFromBundle({})).toEqual(['index.html']);
  });
});

describe('buildManifest', () => {
  const read = (contents: Record<string, string>) => (file: string) => Buffer.from(contents[file] ?? '');

  it('lists the files as absolute paths and is stable for the same bytes, whatever the order', () => {
    const contents = { 'index.html': 'a', 'assets/x.js': 'b' };
    const one = buildManifest(['index.html', 'assets/x.js'], read(contents));
    const two = buildManifest(['assets/x.js', 'index.html'], read(contents));
    expect(one.files).toEqual(['/index.html', '/assets/x.js']);
    expect(one.version).toBe(two.version);
    expect(one.version).toMatch(/^[0-9a-f]{12}$/);
  });

  it('changes the version when a file changes', () => {
    const files = ['index.html'];
    expect(buildManifest(files, read({ 'index.html': 'a' })).version).not.toBe(buildManifest(files, read({ 'index.html': 'b' })).version);
  });
});

describe('stampServiceWorker', () => {
  it('replaces every placeholder with the version', () => {
    const out = stampServiceWorker(`const V='${SW_VERSION_PLACEHOLDER}'; // ${SW_VERSION_PLACEHOLDER}`, 'abc123');
    expect(out).toBe("const V='abc123'; // abc123");
  });

  it('fails loudly when the worker has no placeholder, so a version is never skipped', () => {
    expect(() => stampServiceWorker('const V = 1', 'abc')).toThrow(/__GW_VERSION__/);
  });
});

describe('writeServiceWorkerFiles', () => {
  it('writes sw-manifest.json with the icons and the favicon and stamps the same version into sw.js', () => {
    const dir = outDir({
      'index.html': '<html></html>',
      'assets/index-aaa.js': 'console.log(1)',
      'favicon.svg': '<svg/>',
      'icons/icon-192.png': 'png',
      'sw.js': `const VERSION = '${SW_VERSION_PLACEHOLDER}';`,
    });
    const manifest = writeServiceWorkerFiles(dir, ['assets/index-aaa.js', 'index.html']);
    const onDisk = JSON.parse(readFileSync(path.join(dir, SW_MANIFEST_FILE), 'utf8'));
    expect(onDisk).toEqual(manifest);
    expect(manifest.files).toEqual(['/assets/index-aaa.js', '/favicon.svg', '/icons/icon-192.png', '/index.html']);
    expect(readFileSync(path.join(dir, 'sw.js'), 'utf8')).toBe(`const VERSION = '${manifest.version}';`);
  });

  it('gives sw.js different bytes in a new build, so the browser installs it', () => {
    const build = (script: string) => {
      const dir = outDir({ 'index.html': 'i', 'assets/a.js': script, 'sw.js': `'${SW_VERSION_PLACEHOLDER}'` });
      writeServiceWorkerFiles(dir, ['assets/a.js', 'index.html']);
      return readFileSync(path.join(dir, 'sw.js'), 'utf8');
    };
    expect(build('one')).not.toBe(build('two'));
  });
});

describe('swManifestPlugin', () => {
  it('only runs in a build, never in the dev server', () => {
    expect(swManifestPlugin().apply).toBe('build');
  });
});
