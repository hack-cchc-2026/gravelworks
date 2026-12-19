import { describe, expect, it } from 'vitest';

/*
 * Nothing visible ends in «…». A text that does not fit wraps between words (`gw-wrap`). Only what truly cannot grow
 * may be cut, and each of those keeps its whole text in title (and in aria-label when it is a control).
 */

/** The only rules allowed to cut a text with an ellipsis or a line clamp: file, then the rule's selector. */
const APPROVED = new Set([
  // The top bar is one row of fixed height: a long project name is cut there (it is whole in the page head).
  'app/projectSwitcher.css .gw-switcher__label',
  // A chip floating on the canvas.
  'styles/editor.css .gw-sheet-chip__text',
  // A chip inside a calendar cell.
  'tablero/tablero.css .gw-cal__chip-text',
  // The cells of a dense preview table of pasted rows.
  'itemizado/licitacion/licitacion.css .gw-licitacion__table--preview tbody td',
  // A lane of the schedule chart has a fixed height, aligned with its bars.
  'gestion/cronograma/cronograma.css .gw-crono__lane-name',
  'gestion/cronograma/cronograma.css .gw-crono__lane-sub',
]);

const css = import.meta.glob('/src/**/*.css', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
const code = import.meta.glob(['/src/**/*.tsx', '/src/**/*.ts', '!/src/**/*.test.*'], { query: '?raw', import: 'default', eager: true }) as Record<
  string,
  string
>;

const CUT = /text-overflow:\s*ellipsis|line-clamp/;

/** Every rule of a style sheet that cuts its text, as «file selector». */
function cuts(file: string, sheet: string): string[] {
  const name = file.replace(/^\/src\//, '');
  return sheet
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .split('}')
    .filter((block) => block.includes('{') && CUT.test(block.slice(block.lastIndexOf('{'))))
    .map((block) => `${name} ${block.slice(0, block.lastIndexOf('{')).split(/[{;]/).pop()!.trim().replace(/\s+/g, ' ')}`);
}

describe('no ellipsis', () => {
  it('cuts a text only in the approved rules', () => {
    const found = Object.entries(css).flatMap(([file, sheet]) => cuts(file, sheet));
    expect(found.filter((rule) => !APPROVED.has(rule))).toEqual([]);
    // An approved rule that no longer cuts leaves the list.
    expect([...APPROVED].filter((rule) => !found.includes(rule))).toEqual([]);
  });

  it('writes no visible text ending in «…»', () => {
    const offenders = Object.entries(code)
      .flatMap(([file, source]) =>
        source
          .replace(/\/\*[\s\S]*?\*\//g, '')
          .split('\n')
          .filter((line) => !line.trim().startsWith('//') && /…\s*(['"`<]|$)/.test(line))
          .map((line) => `${file}: ${line.trim()}`),
      );
    expect(offenders).toEqual([]);
  });
});
