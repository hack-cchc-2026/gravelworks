import { UOM_LABEL } from '../domain/quantityMatrix';
import { slug } from '../export/filenames';
import { CSV_BOM, CSV_SEPARATOR, csvField } from '../itemizado/csv';
import { MISSING_TEXT, type Materiales } from './rows';

const EOL = '\r\n';

/**
 * A number with the decimal comma of es-CL and no thousands separator, so Excel reads it as a number.
 * Two decimals, a whole one written whole; empty when missing.
 */
function csvNumber(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return '';
  return value.toFixed(Number.isInteger(value) ? 0 : 2).replace('.', ',');
}

/** A rate or a waste as it was written: "80", "1,05". */
function csvPlain(value: number | null): string {
  return value === null ? '' : String(value).replace('.', ',');
}

/**
 * The materials as the screen shows them: first the total of each material, then what each condition declares.
 * A total that cannot be added up is left empty with its reason, never a partial sum.
 */
export function buildCsv({ partidas, totals }: Materiales): string {
  const lines: string[][] = [['Material', 'Grado', 'Unidad', 'Cantidad', 'Pérdida (%)', 'Total', 'Partidas', 'Estado']];
  for (const total of totals) {
    lines.push([
      total.name,
      total.grade,
      total.unit,
      csvNumber(total.subtotal),
      csvPlain(total.loss),
      csvNumber(total.total),
      total.partidas.join(', '),
      total.pending === null ? '' : `Pendiente: ${total.pending}`,
    ]);
  }

  lines.push([]);
  lines.push(['Partida', 'Base', 'Cantidad base', 'Unidad base', 'Material', 'Grado', 'Rendimiento', 'Unidad', 'Cantidad', 'Estado']);
  for (const partida of partidas) {
    for (const line of partida.lines) {
      const { item, base } = line;
      let status = '';
      if (line.missing !== null) status = MISSING_TEXT[line.missing];
      else if (line.pending !== null) status = `Pendiente: ${line.pending}`;
      lines.push([
        partida.name,
        base?.quantityName ?? '',
        base && base.pending === null ? csvNumber(base.value) : '',
        base ? (UOM_LABEL[base.uom] ?? base.uom) : '',
        item.name.trim(),
        item.grade.trim(),
        csvPlain(item.rate),
        item.unit,
        csvNumber(line.quantity),
        status,
      ]);
    }
  }

  return CSV_BOM + lines.map((line) => line.map(csvField).join(CSV_SEPARATOR)).join(EOL) + EOL;
}

export function materialesFileName(projectName: string | undefined): string {
  return `${slug(projectName ?? '', 'proyecto')}-materiales.csv`;
}
