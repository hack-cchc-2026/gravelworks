// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { buildCsv, consultasFileName } from './csv';
import type { Consulta } from './list';

const HEADER = '\uFEFFN°;Tipo;Hoja;Partida;Motivo;Pregunta';

const consulta = (overrides: Partial<Consulta>): Consulta => ({
  id: 'x',
  kind: 'propia',
  title: 'Consulta propia',
  reason: '',
  detail: '',
  question: 'Pregunta',
  proposed: '',
  edited: false,
  resolved: false,
  answeredBy: [],
  closedByAnswer: false,
  targets: [],
  ...overrides,
});
const lines = (items: Consulta[]) => buildCsv(items).split('\r\n');

describe('buildCsv of the pendientes, by kind', () => {
  it('a sheet without scale puts its sheet in Hoja and leaves Partida empty', () => {
    const item = consulta({
      kind: 'sin-escala',
      title: 'A-102',
      reason: 'Falta fijar la escala',
      targets: [{ pageId: 'p2', pageName: 'A-102', conditionId: null }],
    });
    expect(lines([item])[1]).toBe('1;Hoja sin escala;A-102;;Falta fijar la escala;Pregunta');
  });

  it('a sheet with error is the same shape with its own type', () => {
    const item = consulta({
      kind: 'error',
      title: 'A-103',
      reason: 'No se pudo procesar',
      targets: [{ pageId: 'p3', pageName: 'A-103', conditionId: null }],
    });
    expect(lines([item])[1]).toBe('1;Hoja con error;A-103;;No se pudo procesar;Pregunta');
  });

  it('a quantity not measured has the partida in its column and every sheet, joined', () => {
    const item = consulta({
      kind: 'no-medida',
      title: 'Muro perimetral',
      reason: 'Falta el alto',
      targets: [
        { pageId: 'p1', pageName: 'A-101', conditionId: 'c1' },
        { pageId: 'p2', pageName: 'A-102', conditionId: 'c1' },
      ],
    });
    expect(lines([item])[1]).toBe('1;Cantidad sin medir;A-101, A-102;Muro perimetral;Falta el alto;Pregunta');
  });

  it('a partida without measurement has no sheet, even if a target names one', () => {
    const item = consulta({ kind: 'sin-medicion', title: 'Pilar', reason: 'Sin ninguna medición', targets: [{ pageId: 'p1', pageName: 'A-101', conditionId: 'c3' }] });
    expect(lines([item])[1]).toBe('1;Partida sin medición;;Pilar;Sin ninguna medición;Pregunta');
  });

  it('a target without a sheet name is left out of the Hoja column, not written as "null"', () => {
    const item = consulta({
      kind: 'no-medida',
      title: 'Muro',
      targets: [
        { pageId: null, pageName: null, conditionId: 'c1' },
        { pageId: 'p1', pageName: 'A-101', conditionId: 'c1' },
      ],
    });
    const line = lines([item])[1];
    expect(line).toContain(';A-101;Muro;');
    expect(line).not.toContain('null');
  });

  it('an own query has no sheet, no partida and no reason, whatever its title says', () => {
    expect(lines([consulta({ title: 'Algo' })])[1]).toBe('1;Consulta propia;;;;Pregunta');
  });
});

describe('buildCsv of the pendientes, numbering and text', () => {
  it('numbers from 1 and skips a query the person emptied, without leaving a gap', () => {
    const out = lines([
      consulta({ id: 'a', question: 'Primera' }),
      consulta({ id: 'b', question: '   ' }),
      consulta({ id: 'c', question: '' }),
      consulta({ id: 'd', question: 'Cuarta' }),
    ]);
    expect(out.slice(1, 3)).toEqual(['1;Consulta propia;;;;Primera', '2;Consulta propia;;;;Cuarta']);
    expect(out).toHaveLength(4);
  });

  it('trims the question', () => {
    expect(lines([consulta({ question: '  ¿Hay planos de estructura?  ' })])[1]).toBe('1;Consulta propia;;;;¿Hay planos de estructura?');
  });

  it('quotes a question with a line break and keeps the break inside the cell', () => {
    const csv = buildCsv([consulta({ question: 'Línea uno\nlínea dos' })]);
    expect(csv).toContain('"Línea uno\nlínea dos"');
  });

  it('doubles the quotes of a question and quotes the separator', () => {
    expect(lines([consulta({ question: 'Dice "sí"; ¿y no?' })])[1]).toBe('1;Consulta propia;;;;"Dice ""sí""; ¿y no?"');
  });

  it('defuses a question that starts like a formula', () => {
    expect(lines([consulta({ question: '=1+1' })])[1]).toBe("1;Consulta propia;;;;'=1+1");
    expect(lines([consulta({ question: '-5 m de cota' })])[1]).toBe("1;Consulta propia;;;;'-5 m de cota");
  });

  it('keeps accents and ñ', () => {
    expect(lines([consulta({ question: 'Ñuñoa: ¿cuál es la cota?' })])[1]).toContain('Ñuñoa: ¿cuál es la cota?');
  });

  it('with nothing to send it is the header and a line break, with the BOM', () => {
    expect(buildCsv([])).toBe(`${HEADER}\r\n`);
    expect(buildCsv([consulta({ question: ' ' })])).toBe(`${HEADER}\r\n`);
  });

  it('ends every line, the last included, with CRLF', () => {
    const csv = buildCsv([consulta({ question: 'a' }), consulta({ question: 'b' })]);
    expect(csv.endsWith('\r\n')).toBe(true);
    expect(csv.split('\r\n')).toHaveLength(4);
  });
});

describe('consultasFileName, edges', () => {
  it('falls back when the name has nothing usable', () => {
    expect(consultasFileName('')).toBe('proyecto-consultas.csv');
    expect(consultasFileName('¡¿?!')).toBe('proyecto-consultas.csv');
  });

  it('writes the ñ and the accents as plain letters', () => {
    expect(consultasFileName('Liceo Ñuñoa Maipú')).toBe('liceo-nunoa-maipu-consultas.csv');
  });
});
