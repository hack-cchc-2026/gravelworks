import { CSV_BOM, CSV_SEPARATOR, csvField } from '../itemizado/csv';
import { slug } from '../export/filenames';
import { sendable, type Consulta } from './list';

export { downloadCsv } from '../itemizado/csv';

const EOL = '\r\n';

const KIND_LABEL: Record<Consulta['kind'], string> = {
  'sin-escala': 'Hoja sin escala',
  error: 'Hoja con error',
  'no-medida': 'Cantidad sin medir',
  'sin-medicion': 'Partida sin medición',
  propia: 'Consulta propia',
};

/** Own queries and the title of a sheet pending are not a partida: which column they go in. */
function columns(item: Consulta): { sheet: string; partida: string } {
  const sheets = item.targets.map((target) => target.pageName).filter((name): name is string => name !== null);
  if (item.kind === 'sin-escala' || item.kind === 'error') return { sheet: sheets.join(', '), partida: '' };
  if (item.kind === 'no-medida') return { sheet: sheets.join(', '), partida: item.title };
  if (item.kind === 'sin-medicion') return { sheet: '', partida: item.title };
  return { sheet: '', partida: '' };
}

/** The active queries as a table for Excel in Spanish: number, type, sheet, partida, reason and the question to send. */
export function buildCsv(items: readonly Consulta[]): string {
  const lines: string[][] = [['N°', 'Tipo', 'Hoja', 'Partida', 'Motivo', 'Pregunta']];
  sendable(items).forEach((item, index) => {
    const { sheet, partida } = columns(item);
    lines.push([String(index + 1), KIND_LABEL[item.kind], sheet, partida, item.reason, item.question.trim()]);
  });
  return CSV_BOM + lines.map((line) => line.map(csvField).join(CSV_SEPARATOR)).join(EOL) + EOL;
}

export function consultasFileName(projectName: string | undefined): string {
  return `${slug(projectName ?? '', 'proyecto')}-consultas.csv`;
}
