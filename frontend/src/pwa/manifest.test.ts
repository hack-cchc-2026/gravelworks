import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const publicDir = path.resolve(__dirname, '..', '..', 'public');
const manifest = JSON.parse(readFileSync(path.join(publicDir, 'manifest.webmanifest'), 'utf8')) as Record<string, unknown>;
const index = readFileSync(path.resolve(__dirname, '..', '..', 'index.html'), 'utf8');

type Icon = { src: string; sizes: string; type: string; purpose?: string };

describe('manifest.webmanifest', () => {
  it('has what a browser needs to offer the installation', () => {
    expect(manifest.name).toBe('GravelWorks, tu subgerente de construcción');
    expect(manifest.short_name).toBe('GravelWorks');
    expect(manifest.lang).toBe('es-CL');
    expect(manifest.start_url).toBe('/');
    expect(manifest.scope).toBe('/');
    expect(manifest.display).toBe('standalone');
    expect(manifest.theme_color).toMatch(/^#[0-9a-f]{6}$/i);
    expect(manifest.background_color).toMatch(/^#[0-9a-f]{6}$/i);
  });

  it('has the icons of 192 and 512, one of them maskable, and the files exist', () => {
    const icons = manifest.icons as Icon[];
    const find = (sizes: string, purpose: string) => icons.find((icon) => icon.sizes === sizes && (icon.purpose ?? 'any') === purpose);
    expect(find('192x192', 'any')).toBeDefined();
    expect(find('512x512', 'any')).toBeDefined();
    expect(find('512x512', 'maskable')).toBeDefined();
    for (const icon of icons) expect(existsSync(path.join(publicDir, icon.src))).toBe(true);
  });

  it('has shortcuts to Proyectos and Tablero that point inside the scope', () => {
    const shortcuts = manifest.shortcuts as { name: string; url: string }[];
    expect(shortcuts.map((shortcut) => shortcut.name)).toEqual(['Proyectos', 'Tablero']);
    for (const shortcut of shortcuts) expect(shortcut.url.startsWith('/')).toBe(true);
  });

  it('uses the colors of the tokens', () => {
    const tokens = readFileSync(path.resolve(__dirname, '..', 'styles', 'tokens.css'), 'utf8');
    expect(tokens).toContain(`--gw-stone-50: ${manifest.background_color}`);
  });

  it('is linked from index.html with the theme color and the iOS tags', () => {
    expect(index).toContain('<link rel="manifest" href="/manifest.webmanifest"');
    expect(index).toContain(`<meta name="theme-color" content="${manifest.theme_color}"`);
    expect(index).toContain('rel="apple-touch-icon"');
    expect(index).toContain('name="apple-mobile-web-app-capable" content="yes"');
  });
});
