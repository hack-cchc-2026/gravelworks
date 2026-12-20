// @vitest-environment node
import { describe, expect, it } from 'vitest';
import indexHtml from '../../index.html?raw';
import manifestText from '../../public/manifest.webmanifest?raw';
import tokens from '../styles/tokens.css?raw';

const manifest = JSON.parse(manifestText) as Record<string, unknown>;
const index = indexHtml;
// Paths of the files in public/, as the browser asks for them.
const publicFiles = Object.keys(import.meta.glob('../../public/**/*', { query: '?url' })).map((file) => file.replace('../../public', ''));

type Icon = { src: string; sizes: string; type: string; purpose?: string };

describe('manifest.webmanifest', () => {
  it('has what a browser needs to offer the installation', () => {
    expect(manifest.name).toBe('GravelWorks, tu agente de construcción');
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
    for (const icon of icons) expect(publicFiles).toContain(icon.src);
  });

  it('has shortcuts to Proyectos and Tablero that point inside the scope', () => {
    const shortcuts = manifest.shortcuts as { name: string; url: string }[];
    expect(shortcuts.map((shortcut) => shortcut.name)).toEqual(['Proyectos', 'Tablero']);
    for (const shortcut of shortcuts) expect(shortcut.url.startsWith('/')).toBe(true);
  });

  it('uses the colors of the tokens', () => {
    expect(tokens).toContain(`--gw-stone-50: ${manifest.background_color}`);
  });

  it('is linked from index.html with the theme color and the iOS tags', () => {
    expect(index).toContain('<link rel="manifest" href="/manifest.webmanifest"');
    expect(index).toContain(`<meta name="theme-color" content="${manifest.theme_color}"`);
    expect(index).toContain('rel="apple-touch-icon"');
    expect(index).toContain('name="apple-mobile-web-app-capable" content="yes"');
  });
});
