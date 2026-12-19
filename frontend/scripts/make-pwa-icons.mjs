// Renders the PNG icons of the PWA from the mark of public/favicon.svg, with the Chrome already on the machine
// (no package). Usage: node scripts/make-pwa-icons.mjs [path-to-chrome]
// Writes public/icons/icon-192.png, icon-512.png and icon-maskable-512.png.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'public', 'icons');
const chrome =
  process.argv[2] ??
  [
    process.env.CHROME_PATH,
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    '/usr/bin/google-chrome',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ].find((candidate) => candidate && existsSync(candidate));
if (!chrome) throw new Error('Chrome not found: pass its path as the first argument or set CHROME_PATH.');

const MARK = 'M7 22.5 13 10l4.5 8 2.5-4 5 8.5z';
// «any»: the rounded tile of the favicon on a transparent corner. «maskable»: full-bleed square, the mark inside the
// central 80% safe zone, because the system cuts the shape (circle, squircle) itself.
const ANY = `<rect width="32" height="32" rx="7" fill="#1b1e23"/><path d="${MARK}" fill="#f5a524"/>`;
const MASKABLE = `<rect width="32" height="32" fill="#1b1e23"/><path d="${MARK}" fill="#f5a524" transform="translate(16 16) scale(1.1) translate(-16 -16.25)"/>`;

const jobs = [
  { file: 'icon-192.png', size: 192, body: ANY },
  { file: 'icon-512.png', size: 512, body: ANY },
  { file: 'icon-maskable-512.png', size: 512, body: MASKABLE },
];

mkdirSync(out, { recursive: true });
const tmp = mkdtempSync(path.join(tmpdir(), 'gw-icons-'));
try {
  for (const { file, size, body } of jobs) {
    const page = path.join(tmp, `${file}.html`);
    writeFileSync(
      page,
      `<!doctype html><meta charset="utf-8"><style>html,body{margin:0;background:transparent}svg{display:block;width:${size}px;height:${size}px}</style>` +
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">${body}</svg>`,
    );
    execFileSync(chrome, [
      '--headless=new',
      '--disable-gpu',
      '--hide-scrollbars',
      '--default-background-color=00000000',
      `--user-data-dir=${path.join(tmp, 'profile')}`,
      `--window-size=${size},${size}`,
      `--screenshot=${path.join(out, file)}`,
      pathToFileURL(page).href,
    ], { stdio: 'ignore' });
    console.log('wrote', path.join('public', 'icons', file));
  }
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
