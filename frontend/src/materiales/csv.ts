import { UOM_LABEL } from '../domain/quantityMatrix';
import { slug } from '../export/filenames';
import { CSV_BOM, CSV_SEPARATOR, csvField } from '../itemizado/csv';
import { ELEMENT_LABEL, ELEMENTS } from './elements';
import { MISSING_SPEC, MISSING_TEXT, specificationOf } from './materialLines';
import type { Materiales } from './rows';
import { MATERIAL_KIND_LABEL } from './store';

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
 * The materials list as the tab shows it, without prices: first each material with its specification, its total
 * and its quantity per element, then what each condition declares. A quantity that cannot be added up is left empty
 * with its reason, never a partial sum.
 */
export function buildCsv({ lines, partidas }: Materiales): string {
  const rows: string[][] = [
    ['Material', 'Especificación', 'Unidad', 'Cantidad', 'Pérdida (%)', 'Total', ...ELEMENTS.map((element) => ELEMENT_LABEL[element]), 'Partidas', 'Estado'],
  ];
  for (const line of lines) {
    rows.push([
      line.material,
      line.specification,
      line.unit,
      csvNumber(line.quantity),
      csvPlain(line.loss),
      csvNumber(line.total),
      ...ELEMENTS.map((element) => csvNumber(line.byElement.find((part) => part.element === element)?.quantity ?? null)),
      line.partidas.join(', '),
      line.pending === null ? '' : `Pendiente: ${line.pending}`,
    ]);
  }

  rows.push([]);
  rows.push(['Partida', 'Elemento', 'Base', 'Cantidad base', 'Unidad base', 'Material', 'Tipo', 'Especificación', 'Rendimiento', 'Unidad', 'Cantidad', 'Estado']);
  for (const partida of partidas) {
    for (const use of partida.uses) {
      const { item, base } = use;
      let status = '';
      if (use.missing !== null) status = MISSING_TEXT[use.missing];
      else if (use.pending !== null) status = `Pendiente: ${use.pending}`;
      rows.push([
        partida.name,
        ELEMENT_LABEL[partida.element],
        base?.quantityName ?? '',
        base && base.pending === null ? csvNumber(base.value) : '',
        base ? (UOM_LABEL[base.uom] ?? base.uom) : '',
        item.name.trim(),
        MATERIAL_KIND_LABEL[item.kind],
        specificationOf(item) ?? MISSING_SPEC,
        csvPlain(item.rate),
        item.unit,
        csvNumber(use.quantity),
        status,
      ]);
    }
  }

  return CSV_BOM + rows.map((row) => row.map(csvField).join(CSV_SEPARATOR)).join(EOL) + EOL;
}

export function materialesFileName(projectName: string | undefined): string {
  return `${slug(projectName ?? '', 'proyecto')}-materiales.csv`;
}
