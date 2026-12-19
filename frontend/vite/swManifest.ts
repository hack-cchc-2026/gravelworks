/**
 * Build-only Vite plugin for the service worker (public/sw.js), with no dependencies.
 *
 * After the build it writes `sw-manifest.json` (the files of the shell to keep offline and a version) and stamps
 * that version into the copy of `sw.js` in the output, so a new build changes the worker's bytes and the browser
 * installs it. The shell is the index and what it needs to start (the entry chunk, its static imports, their CSS
 * and fonts) plus the icons; lazy chunks such as the 3D view are kept by the worker the first time they are used.
 */
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { Plugin } from 'vite';

export const SW_VERSION_PLACEHOLDER = '__GW_VERSION__';
export const SW_MANIFEST_FILE = 'sw-manifest.json';

export type SwManifest = { version: string; files: string[] };

/** The part of Rollup's bundle that is read: enough to be built by hand in a test. */
export type BundleLike = Record<
  string,
  {
    type: 'chunk' | 'asset';
    fileName: string;
    isEntry?: boolean;
    imports?: string[];
    viteMetadata?: { importedCss?: Set<string>; importedAssets?: Set<string> };
  }
>;

/** Files of the shell found in the bundle, as output paths (`assets/app-abc.js`), sorted. The index is always in. */
export function shellFilesFromBundle(bundle: BundleLike): string[] {
  const files = new Set<string>(['index.html']);
  const seen = new Set<string>();
  const visit = (name: string) => {
    if (seen.has(name)) return;
    seen.add(name);
    const chunk = bundle[name];
    if (!chunk || chunk.type !== 'chunk') return;
    files.add(chunk.fileName);
    chunk.viteMetadata?.importedCss?.forEach((file) => files.add(file));
    chunk.viteMetadata?.importedAssets?.forEach((file) => files.add(file));
    // Static imports only: dynamic ones (lazy screens) are not in `imports`.
    chunk.imports?.forEach(visit);
  };
  for (const item of Object.values(bundle)) if (item.type === 'chunk' && item.isEntry) visit(item.fileName);
  return [...files].sort();
}

/** Same version for the same bytes: the hash covers the name and the content of every file. */
export function buildManifest(files: string[], read: (file: string) => Uint8Array): SwManifest {
  const hash = createHash('sha256');
  for (const file of [...files].sort()) {
    hash.update(`${file}\0`);
    hash.update(read(file));
    hash.update('\0');
  }
  return { version: hash.digest('hex').slice(0, 12), files: files.map((file) => `/${file}`) };
}

export function stampServiceWorker(source: string, version: string): string {
  if (!source.includes(SW_VERSION_PLACEHOLDER)) throw new Error(`sw.js has no ${SW_VERSION_PLACEHOLDER} to replace`);
  return source.replaceAll(SW_VERSION_PLACEHOLDER, version);
}

/** What the public folder brings that the shell needs: the favicon and the icons. */
function publicShellFiles(outDir: string): string[] {
  const extra = ['favicon.svg'].filter((file) => existsSync(path.join(outDir, file)));
  const iconsDir = path.join(outDir, 'icons');
  const icons = existsSync(iconsDir) ? readdirSync(iconsDir).map((file) => `icons/${file}`) : [];
  return [...extra, ...icons];
}

/** Writes sw-manifest.json and stamps sw.js inside `outDir`. Returns the manifest. */
export function writeServiceWorkerFiles(outDir: string, bundleFiles: string[]): SwManifest {
  const files = [...new Set([...bundleFiles, ...publicShellFiles(outDir)])].sort();
  const manifest = buildManifest(files, (file) => readFileSync(path.join(outDir, file)));
  const swPath = path.join(outDir, 'sw.js');
  writeFileSync(swPath, stampServiceWorker(readFileSync(swPath, 'utf8'), manifest.version));
  writeFileSync(path.join(outDir, SW_MANIFEST_FILE), `${JSON.stringify(manifest, null, 2)}\n`);
  return manifest;
}

export function swManifestPlugin(): Plugin {
  let outDir = '';
  let bundleFiles: string[] = [];
  return {
    name: 'gw-sw-manifest',
    apply: 'build',
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir);
    },
    generateBundle(_options, bundle) {
      bundleFiles = shellFilesFromBundle(bundle as unknown as BundleLike);
    },
    // After the public folder has been copied into the output.
    closeBundle: {
      order: 'post',
      handler() {
        if (!bundleFiles.length || !existsSync(path.join(outDir, 'sw.js'))) return;
        writeServiceWorkerFiles(outDir, bundleFiles);
      },
    },
  };
}
