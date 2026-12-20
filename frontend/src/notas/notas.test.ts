// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { buildRows } from '../itemizado/rows';
import { CONDITIONS, MURO_LM, PAGES, RADIER, TAKEOFFS, TOTALS } from '../itemizado/testData';
import { buildPresupuestoCsv } from '../presupuesto/csv';
import { DEFAULT_PERCENTAGES } from '../presupuesto/summary';
import { addNota, loadNotas, patchNota, removeNota } from './actions';
import { isComplete, notasProgress, type Nota, type NotasState } from './model';
import { notasParaImprimir } from './print';
import { readNotas } from './store';
import { NOTAS_TEMPLATE, templateNotas } from './template';
import { linkTargets } from './useNotasImprimibles';

const nota = (patch: Partial<Nota> & Pick<Nota, 'id'>): Nota => ({ section: 'generales', title: patch.id, text: 'Texto.', link: null, fromTemplate: false, ...patch });

let n = 0;
const makeId = () => `n-${++n}`;

describe('template', () => {
  it('has general and technical notes with the topics asked for', () => {
    const notes = templateNotas(makeId);
    expect(notes).toHaveLength(NOTAS_TEMPLATE.length);
    const generales = notes.filter((item) => item.section === 'generales').map((item) => item.title);
    const tecnicas = notes.filter((item) => item.section === 'tecnicas').map((item) => item.title);
    expect(generales).toEqual(['Validez de la oferta', 'Moneda y reajuste', 'Forma de pago', 'Plazo de ejecución', 'Exclusiones generales', 'Lo que no incluye']);
    expect(tecnicas).toEqual(['Supuestos de cubicación', 'Especificaciones asumidas', 'Partidas con alternativa', 'Sujeto a aclaración']);
    expect(notes.every((item) => item.fromTemplate && item.link === null)).toBe(true);
  });

  it('is not complete when it was just loaded: every text has a field to fill in', () => {
    const notes = templateNotas(makeId);
    expect(notes.some(isComplete)).toBe(false);
    expect(notasProgress(notes)).toEqual({ complete: 0, total: 10, own: 0 });
  });
});

describe('isComplete and the progress', () => {
  it('needs text and no field between brackets', () => {
    expect(isComplete({ text: 'Validez de 30 días.' })).toBe(true);
    expect(isComplete({ text: 'Validez de [30] días.' })).toBe(false);
    expect(isComplete({ text: '   ' })).toBe(false);
  });

  it('counts the complete notes of the template and keeps the own ones apart', () => {
    const items = [
      nota({ id: 'a', fromTemplate: true }),
      nota({ id: 'b', fromTemplate: true, text: 'Falta [esto]' }),
      nota({ id: 'c', fromTemplate: true, text: '' }),
      nota({ id: 'd' }),
    ];
    expect(notasProgress(items)).toEqual({ complete: 1, total: 3, own: 1 });
  });

  it('edits move the progress', () => {
    const loaded = loadNotas({ items: [] }, templateNotas(makeId), 'append');
    const first = loaded.items[0]!;
    const edited = patchNota(loaded, first.id, { text: 'Esta oferta tiene una validez de 45 días corridos.' });
    expect(notasProgress(edited.items).complete).toBe(1);
  });
});

describe('actions', () => {
  it('adds an empty own note at the end of its section and removes it', () => {
    const state = addNota({ items: [nota({ id: 'a' })] }, 'tecnicas', 'new');
    expect(state.items.at(-1)).toEqual({ id: 'new', section: 'tecnicas', title: '', text: '', link: null, fromTemplate: false });
    expect(removeNota(state, 'new').items).toHaveLength(1);
  });

  it('loads the template after the notes there are, or in place of them', () => {
    const template = templateNotas(makeId);
    expect(loadNotas({ items: [nota({ id: 'a' })] }, template, 'append').items).toHaveLength(11);
    expect(loadNotas({ items: [nota({ id: 'a' })] }, template, 'replace').items).toHaveLength(10);
  });

  it('links a note to an aclaración or a partida, and unlinks it', () => {
    let state: NotasState = { items: [nota({ id: 'a' })] };
    state = patchNota(state, 'a', { link: { kind: 'aclaracion', id: 'acl:1', label: 'Aclaración N.º 14' } });
    expect(state.items[0]!.link).toEqual({ kind: 'aclaracion', id: 'acl:1', label: 'Aclaración N.º 14' });
    state = patchNota(state, 'a', { link: { kind: 'partida', key: RADIER, label: 'Radier' } });
    expect(state.items[0]!.link).toMatchObject({ kind: 'partida', key: RADIER });
    state = patchNota(state, 'a', { link: null });
    expect(state.items[0]!.link).toBeNull();
  });
});

describe('notasParaImprimir', () => {
  const items = [
    nota({ id: 'a', section: 'generales', title: 'Validez', text: '30 días.' }),
    nota({ id: 'b', section: 'tecnicas', title: 'Radier', text: 'Se asume H25.', link: { kind: 'partida', key: RADIER, label: 'Radier' } }),
    nota({ id: 'c', section: 'generales', title: 'Pago', text: 'Mensual.', link: { kind: 'aclaracion', id: 'acl:9', label: 'Aclaración N.º 9' } }),
    nota({ id: 'd', section: 'tecnicas', title: 'Vacía', text: '  ' }),
  ];

  it('goes section by section, numbering inside each one, and leaves out a note without text', () => {
    expect(notasParaImprimir(items)).toEqual([
      {
        heading: 'Notas generales',
        items: [
          { code: 'G1', title: 'Validez', text: '30 días.', reference: null },
          { code: 'G2', title: 'Pago', text: 'Mensual.', reference: 'Aclaración N.º 9' },
        ],
      },
      { heading: 'Notas técnicas', items: [{ code: 'T1', title: 'Radier', text: 'Se asume H25.', reference: 'Radier' }] },
    ]);
  });

  it('says when the target of a link no longer exists', () => {
    const targets = linkTargets([], [{ key: MURO_LM }]);
    const printed = notasParaImprimir(items, targets);
    expect(printed[0]!.items[1]!.reference).toBe('Aclaración N.º 9 (ya no existe)');
    expect(printed[1]!.items[0]!.reference).toBe('Radier (ya no existe)');
    const alive = notasParaImprimir(items, linkTargets(['acl:9'], [{ key: RADIER }]));
    expect(alive[0]!.items[1]!.reference).toBe('Aclaración N.º 9');
    expect(alive[1]!.items[0]!.reference).toBe('Radier');
  });

  it('is empty without notes', () => {
    expect(notasParaImprimir([])).toEqual([]);
  });
});

describe('readNotas', () => {
  it('reads what was saved, with its links', () => {
    const items = [nota({ id: 'a', link: { kind: 'partida', key: 'k', label: 'L' } })];
    expect(readNotas(JSON.stringify({ items }))).toEqual({ items });
  });

  it('drops what is not a note and a link that is not one', () => {
    const saved = JSON.stringify({ items: [{ id: 'a', section: 'generales', title: 'T', text: 'x', link: { kind: 'otro', label: 'L' } }, { id: 'b', section: 'nada', title: 'T', text: 'x' }, 7] });
    expect(readNotas(saved)).toEqual({ items: [{ id: 'a', section: 'generales', title: 'T', text: 'x', link: null, fromTemplate: false }] });
    expect(readNotas(null)).toEqual({ items: [] });
  });
});

describe('the notes in the CSV of the presupuesto', () => {
  const rows = buildRows({ conditions: CONDITIONS, totals: TOTALS, pages: PAGES, takeoffs: new Map(Object.entries(TAKEOFFS)) });
  const prices = { [RADIER]: 10_000, [MURO_LM]: 2_500 };
  const base = { rows, prices, currency: 'CLP' as const, percentages: DEFAULT_PERCENTAGES };
  const split = (text: string) => text.replace(/^\uFEFF/, '').split('\r\n');

  it('is the same file as before when there are no notes', () => {
    const plain = buildPresupuestoCsv(base);
    expect(buildPresupuestoCsv({ ...base, notas: [] })).toBe(plain);
    expect(buildPresupuestoCsv({ ...base, notas: null })).toBe(plain);
  });

  it('puts the notes after the summary, by section, with their reference', () => {
    const notas = notasParaImprimir([
      nota({ id: 'a', title: 'Validez', text: 'Validez de 30 días.' }),
      nota({ id: 'b', section: 'tecnicas', title: 'Radier', text: 'Se asume H25.', link: { kind: 'partida', key: RADIER, label: 'Radier' } }),
    ]);
    const plain = buildPresupuestoCsv(base);
    const text = buildPresupuestoCsv({ ...base, notas });
    expect(text.startsWith(plain.replace(/\r\n$/, ''))).toBe(true);
    const lines = split(text);
    const start = lines.indexOf('Notas al presupuesto');
    expect(lines[start - 1]).toBe('');
    expect(lines.slice(start)).toEqual([
      'Notas al presupuesto',
      'Notas generales',
      'G1;Validez;Validez de 30 días.',
      'Notas técnicas',
      'T1;Radier;Se asume H25. (Ver: Radier)',
      '',
    ]);
  });

  it('quotes a note with line breaks, semicolons or quotes so the file stays in its columns', () => {
    const notas = notasParaImprimir([nota({ id: 'a', title: 'Pago', text: 'Línea uno;\nlínea "dos"' })]);
    expect(buildPresupuestoCsv({ ...base, notas })).toContain('G1;Pago;"Línea uno;\nlínea ""dos"""');
  });

  it('does not let a note become a formula', () => {
    const notas = notasParaImprimir([nota({ id: 'a', title: 'Pago', text: '=SUMA(A1)' })]);
    expect(buildPresupuestoCsv({ ...base, notas })).toContain("G1;Pago;'=SUMA(A1)");
  });

  it('says the gastos generales come from the detail', () => {
    const text = buildPresupuestoCsv({ ...base, ggPercent: 21.84732824427481 });
    const line = split(text).find((entry) => entry.includes('Gastos generales'))!;
    expect(line).toBe(';Gastos generales (GG detallado: 21,8 %);;;;143100;');
  });
});
