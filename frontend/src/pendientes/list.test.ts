// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { buildCsv, consultasFileName } from './csv';
import { detectPendientes } from './detect';
import { buildList, copyText } from './list';
import { PENDING_CONDITIONS, PENDING_PAGES, PENDING_TAKEOFFS, PENDING_TOTALS } from './testData';

const detected = detectPendientes({
  pages: PENDING_PAGES,
  conditions: PENDING_CONDITIONS,
  totals: PENDING_TOTALS,
  takeoffs: new Map(Object.entries(PENDING_TAKEOFFS)),
});
const none = { edits: {}, resolved: [], custom: [] };

describe('buildList', () => {
  it('lists the detected pendings with their proposed question', () => {
    const { active, resolved } = buildList(detected, none);
    expect(active.map((item) => item.id)).toEqual(detected.map((pending) => pending.id));
    expect(active[0].question).toBe(detected[0].question);
    expect(active[0].edited).toBe(false);
    expect(resolved).toEqual([]);
  });

  it('uses the edited text and marks it as edited', () => {
    const { active } = buildList(detected, { ...none, edits: { 'escala:pg-102': 'Necesitamos la escala de A-102.' } });
    expect(active[0].question).toBe('Necesitamos la escala de A-102.');
    expect(active[0].edited).toBe(true);
    expect(active[0].proposed).toBe(detected[0].question);
  });

  it('moves a resolved pending out of the active list and keeps it visible', () => {
    const { active, resolved } = buildList(detected, { ...none, resolved: ['error:pg-103'] });
    expect(active.some((item) => item.id === 'error:pg-103')).toBe(false);
    expect(resolved.map((item) => item.id)).toEqual(['error:pg-103']);
  });

  it('drops what is no longer detected, whatever was saved for it', () => {
    const { active, resolved } = buildList([], { ...none, edits: { 'escala:pg-102': 'x' }, resolved: ['escala:pg-102'] });
    expect(active).toEqual([]);
    expect(resolved).toEqual([]);
  });

  it('adds the own queries after the detected ones', () => {
    const { active } = buildList(detected, { ...none, custom: [{ id: 'propia:1', text: '¿Hay planos de estructura?' }] });
    expect(active.at(-1)).toMatchObject({ id: 'propia:1', kind: 'propia', question: '¿Hay planos de estructura?' });
  });
});

describe('copyText', () => {
  it('numbers the questions, one blank line between them', () => {
    const { active } = buildList(detected.slice(0, 2), none);
    expect(copyText(active)).toBe(`1. ${detected[0].question}\n\n2. ${detected[1].question}`);
  });

  it('indents the lines after the first and skips an emptied question', () => {
    const { active } = buildList(detected.slice(0, 2), { ...none, edits: { 'escala:pg-102': 'Primera línea\nsegunda línea', 'error:pg-103': '  ' } });
    expect(copyText(active)).toBe('1. Primera línea\n   segunda línea');
  });

  it('is empty when there is nothing to send', () => {
    expect(copyText([])).toBe('');
  });
});

describe('buildCsv', () => {
  const { active } = buildList(detected, { ...none, custom: [{ id: 'propia:1', text: 'Una; con "comillas"' }] });

  it('starts with the BOM and uses ; with the headers', () => {
    const csv = buildCsv(active);
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv.split('\r\n')[0]).toBe('\uFEFFN°;Tipo;Hoja;Partida;Motivo;Pregunta');
  });

  it('writes one row per query with sheet and partida', () => {
    const lines = buildCsv(active).split('\r\n');
    expect(lines[1]).toBe(`1;Hoja sin escala;A-102;;Falta fijar la escala;${detected[0].question}`);
    expect(lines[3]).toBe(`3;Cantidad sin medir;A-101;Muro perimetral;Falta el alto;${detected[2].question}`);
    expect(lines[5]).toBe(`5;Partida sin medición;;Pilar;Sin ninguna medición;${detected[4].question}`);
  });

  it('quotes a text with the separator or quotes and writes own queries without sheet or partida', () => {
    const lines = buildCsv(active).split('\r\n');
    expect(lines[6]).toBe('6;Consulta propia;;;;"Una; con ""comillas"""');
    expect(lines.at(-1)).toBe('');
  });

  it('only has the header when there is nothing to send', () => {
    expect(buildCsv([])).toBe('\uFEFFN°;Tipo;Hoja;Partida;Motivo;Pregunta\r\n');
  });
});

describe('consultasFileName', () => {
  it('uses the project name without accents', () => {
    expect(consultasFileName('Sede vecinal Pudahuel')).toBe('sede-vecinal-pudahuel-consultas.csv');
    expect(consultasFileName(undefined)).toBe('proyecto-consultas.csv');
  });
});
