import type { Condition, Page } from '../api/types';
import { paths } from '../app/paths';
import { sheetCode, sheetRevision } from '../comparar/pairs';
import { DIMENSION_FIELDS } from '../conditions/catalog';
import { inchesToMeters } from '../conditions/dimensions';
import { lineOf } from '../itemizado/licitacion/compute';
import type { ItemRow } from '../itemizado/rows';
import { fold } from '../materiales/elements';
import { estaCerrada, nombreBoleta, vigencia } from '../boleta/model';
import { formatDay } from '../gestion/dates';
import { apuTotal, priceSource } from '../presupuesto/apu';
import { sheetsWithNewRevision } from '../resumen/revisions';
import type { RevisionInput } from './input';
import { count, metros, money, num, percent } from './format';
import type { Inconsistencia } from './types';

const base = (partial: Omit<Inconsistencia, 'tipo'>): Inconsistencia => ({ tipo: 'inconsistencia', ...partial });

const isMeasured = (row: ItemRow): boolean => row.pending === null && row.value !== null;

const byCondition = (rows: readonly ItemRow[]): Map<string, ItemRow[]> => {
  const grouped = new Map<string, ItemRow[]>();
  for (const row of rows) grouped.set(row.conditionId, [...(grouped.get(row.conditionId) ?? []), row]);
  return grouped;
};

/** A measured partida with no material line, and a material that hangs from nothing measured. Only when the project uses Materiales. */
export function planoVersusMateriales(input: RevisionInput): Inconsistencia[] {
  const items = input.materiales?.items ?? [];
  if (items.length === 0) return [];
  const found: Inconsistencia[] = [];
  const withMaterial = new Set(items.map((item) => item.conditionId));
  for (const [conditionId, rows] of byCondition(input.rows)) {
    if (withMaterial.has(conditionId) || !rows.some((row) => isMeasured(row) && (row.value ?? 0) > 0)) continue;
    const name = rows[0]?.name ?? '';
    found.push(
      base({
        id: `inc:sin-material:${conditionId}`,
        gravedad: 'media',
        titulo: `«${name}»: partida medida sin material`,
        detalle: 'La partida tiene cantidad en el plano, pero ninguna línea de la lista de materiales sale de ella. Declara su material o confirma que no lleva.',
        origen: { modulo: 'materiales', ref: name },
        enlace: paths.materiales(input.projectId),
      }),
    );
  }
  const conditions = new Map(input.conditions.map((condition) => [condition.id, condition]));
  const rowsByKey = new Map(input.rows.map((row) => [`${row.conditionId}|${row.qkey}`, row]));
  for (const item of items) {
    const condition = conditions.get(item.conditionId);
    const row = rowsByKey.get(`${item.conditionId}|${item.qkey}`);
    const name = item.name.trim() || 'Material sin nombre';
    let motivo: string | null = null;
    if (!condition) motivo = 'La partida de la que sale ya no existe.';
    else if (!row) motivo = `La partida «${condition.name}» ya no tiene la cantidad contra la que se mide.`;
    else if (isMeasured(row) && (row.value ?? 0) === 0) motivo = `La partida «${condition.name}» no tiene cantidad medida.`;
    if (motivo === null) continue;
    found.push(
      base({
        id: `inc:material-huerfano:${item.id}`,
        gravedad: 'media',
        titulo: `«${name}» no tiene partida que lo respalde`,
        detalle: motivo,
        origen: { modulo: 'materiales', ref: name },
        enlace: paths.materiales(input.projectId),
      }),
    );
  }
  return found;
}

/** An area with a volume: the volume must be the area times the thickness of the partida. */
export function espesorVersusVolumen(input: RevisionInput, tolerancia = 0.03): Inconsistencia[] {
  const found: Inconsistencia[] = [];
  const conditions = new Map(input.conditions.map((condition) => [condition.id, condition]));
  for (const [conditionId, rows] of byCondition(input.rows)) {
    const condition = conditions.get(conditionId);
    if (!condition || condition.kind !== 'area' || !condition.height_in) continue;
    const volume = rows.find((row) => row.qkey.startsWith('volume.') && isMeasured(row) && (row.value ?? 0) > 0);
    const areas = rows.filter((row) => /^area(No)?Backouts\./.test(row.qkey) && isMeasured(row) && (row.value ?? 0) > 0);
    if (!volume || areas.length === 0) continue;
    const espesor = inchesToMeters(condition.height_in);
    const calza = areas.some((area) => Math.abs((area.value as number) * espesor - (volume.value as number)) / (volume.value as number) <= tolerancia);
    if (calza) continue;
    const area = areas[0] as ItemRow;
    const esperado = (area.value as number) * espesor;
    const real = volume.value as number;
    const diferencia = ((real - esperado) / esperado) * 100;
    found.push(
      base({
        id: `inc:espesor:${conditionId}`,
        gravedad: Math.abs(diferencia) > 10 ? 'alta' : 'media',
        titulo: `«${condition.name}»: los m² y los m³ no calzan con el espesor`,
        detalle: `${num(area.value as number)} m² por ${metros(condition.height_in)} de espesor dan ${num(esperado)} m³, pero el volumen medido es ${num(real)} m³ (${percent(Math.abs(diferencia))} ${diferencia > 0 ? 'más' : 'menos'}). Revisa si el volumen se calcula sobre la superficie con o sin vanos.`,
        origen: { modulo: 'itemizado', ref: condition.name },
        enlace: paths.itemizado(input.projectId),
      }),
    );
  }
  return found;
}

const REVISIONES_TEXTO = (pages: readonly Page[]): string =>
  pages
    .map((page) => {
      const revision = sheetRevision(page.name);
      return revision ? `rev. ${revision.toUpperCase()}` : page.name;
    })
    .join(' y ');

/** Sheets of the same code with a revision written in the name: the revisions of one level. */
function revisionGroups(pages: readonly Page[]): Page[][] {
  const groups = new Map<string, Page[]>();
  for (const page of pages) {
    const code = sheetCode(page.name);
    if (code !== '') groups.set(code, [...(groups.get(code) ?? []), page]);
  }
  return [...groups.values()].filter((group) => group.length >= 2 && group.some((page) => sheetRevision(page.name) !== null));
}

/** Two revisions of one sheet that still count at the same time: the totals add the level twice. */
export function revisionesSumadas(input: RevisionInput): Inconsistencia[] {
  const old = sheetsWithNewRevision(input.pages, input.superseded);
  const codes = [...new Set(old.map((page) => sheetCode(page.name)))];
  return codes.map((code) => {
    const group = input.pages.filter((page) => sheetCode(page.name) === code && !input.superseded.includes(page.id));
    const name = group[0]?.name.replace(/\s*\(?rev\.?\s*[a-z0-9]+\)?/i, '').trim() ?? code;
    return base({
      id: `inc:revision-doble:${code}`,
      gravedad: 'alta',
      titulo: `${name || code.toUpperCase()}: ${REVISIONES_TEXTO(group)} suman a la vez`,
      detalle: 'Las cantidades de las dos revisiones se suman en el itemizado y en el presupuesto. Marca la revisión anterior como reemplazada en Versiones.',
      origen: { modulo: 'versiones', ref: code.toUpperCase() },
      enlace: paths.versiones(input.projectId),
    });
  });
}

/** The same count of doors, windows or any other item in two revisions of one level must be the same, or the change must be known. */
export function conteosEntreRevisiones(input: RevisionInput): Inconsistencia[] {
  const found: Inconsistencia[] = [];
  const groups = revisionGroups(input.pages.filter((page) => input.takeoffs.has(page.id)));
  for (const group of groups) {
    for (const condition of input.conditions.filter((item) => item.kind === 'count')) {
      const counts = group.map((page) => ({ page, total: (input.takeoffs.get(page.id)?.shapes ?? []).filter((shape) => shape.condition_id === condition.id).length }));
      const totals = new Set(counts.map((entry) => entry.total));
      if (totals.size < 2) continue;
      const code = sheetCode(group[0]?.name ?? '');
      const abierta = /puerta|ventana/.test(fold(condition.name));
      const detalle = counts
        .map((entry) => {
          const revision = sheetRevision(entry.page.name);
          return `${revision ? `rev. ${revision.toUpperCase()}` : entry.page.name}: ${entry.total}`;
        })
        .join('; ');
      found.push(
        base({
          id: `inc:conteo:${condition.id}:${code}`,
          gravedad: abierta ? 'alta' : 'media',
          titulo: `«${condition.name}» cambia de conteo entre revisiones de ${code.toUpperCase()}`,
          detalle: `${detalle}. Confirma que el cambio es real y no una pieza que falta medir.`,
          origen: { modulo: 'versiones', ref: `${code.toUpperCase()} · ${condition.name}` },
          enlace: paths.versiones(input.projectId),
        }),
      );
    }
  }
  return found;
}

/** Partidas measured and without a price, one finding per partida. A missing price is not zero: that cost is not in the offer. */
export function partidasSinPrecio(input: RevisionInput): Inconsistencia[] {
  const found: Inconsistencia[] = [];
  for (const [conditionId, rows] of byCondition(input.rows)) {
    const sin = rows.filter((row) => isMeasured(row) && input.prices[row.key] === undefined);
    if (sin.length === 0) continue;
    const name = rows[0]?.name ?? '';
    found.push(
      base({
        id: `inc:sin-precio:${conditionId}`,
        gravedad: 'media',
        titulo: `«${name}»: partida medida sin precio`,
        detalle: `${count(sin.length, 'cantidad', 'cantidades')} sin precio unitario: no entran en el costo directo. Pon el precio o arma su APU.`,
        origen: { modulo: 'itemizado', ref: name },
        enlace: paths.itemizado(input.projectId),
      }),
    );
  }
  return found;
}

/** A price typed by hand that is far from the APU of the same row. */
export function precioLejosDelApu(input: RevisionInput): Inconsistencia[] {
  const found: Inconsistencia[] = [];
  for (const row of input.rows) {
    const apu = input.apus[row.key];
    const price = input.prices[row.key];
    if (!apu || price === undefined || priceSource(apu, price, input.currency) !== 'diverged') continue;
    const total = apuTotal(apu, input.currency);
    const diferencia = ((price - total) / total) * 100;
    if (Math.abs(diferencia) <= input.rangos.apu) continue;
    found.push(
      base({
        id: `inc:apu:${row.key}`,
        gravedad: Math.abs(diferencia) > input.rangos.apu * 2 ? 'alta' : 'media',
        titulo: `«${row.name}»: el precio está lejos de su APU`,
        detalle: `El precio escrito es ${money(price, input.currency)} y el APU suma ${money(total, input.currency)} (${percent(Math.abs(diferencia))} ${diferencia > 0 ? 'más' : 'menos'}; se acepta hasta ${percent(input.rangos.apu)}).`,
        origen: { modulo: 'presupuesto', ref: row.name },
        enlace: paths.presupuesto(input.projectId),
      }),
    );
  }
  return found;
}

/** Overheads or profit outside the usual range. The range is the person's to change. */
export function gastosFueraDeRango(input: RevisionInput): Inconsistencia[] {
  const { settings } = input.presupuesto;
  const found: Inconsistencia[] = [];
  const check = (campo: 'gg' | 'utilidades', nombre: string) => {
    const valor = settings[campo];
    const { min, max } = input.rangos[campo];
    if (valor >= min && valor <= max) return;
    found.push(
      base({
        id: `inc:rango:${campo}`,
        gravedad: valor > max * 1.5 || valor < min / 2 ? 'alta' : 'media',
        titulo: `${nombre} en ${percent(valor)}, fuera del rango habitual`,
        detalle: `El rango que usa esta revisión es de ${percent(min)} a ${percent(max)}. Si el valor es correcto, ajusta el rango.`,
        origen: { modulo: 'presupuesto', ref: nombre },
        enlace: paths.presupuesto(input.projectId),
      }),
    );
  };
  check('gg', 'Gastos generales');
  check('utilidades', 'Utilidades');
  return found;
}

/** Dates of the tender that cannot be: questions after the close, an answer before the question, a boleta that expires early. */
export function fechasImposibles(input: RevisionInput): Inconsistencia[] {
  if (!input.gestion) return [];
  const { fechas } = input.gestion;
  const found: Inconsistencia[] = [];
  const enlace = paths.gestion(input.projectId);
  const add = (id: string, titulo: string, detalle: string, ref: string, gravedad: Inconsistencia['gravedad'] = 'alta') =>
    found.push(base({ id: `inc:fecha:${id}`, gravedad, titulo, detalle, origen: { modulo: 'gestion', ref }, enlace }));
  if (fechas.cierre !== null && fechas.consultas !== null && fechas.consultas > fechas.cierre) {
    add('consultas', 'Las consultas cierran después del cierre de la licitación', `Consultas: ${formatDay(fechas.consultas)}. Cierre: ${formatDay(fechas.cierre)}.`, 'Consultas');
  }
  if (fechas.cierre !== null && fechas.respuestas !== null && fechas.respuestas > fechas.cierre) {
    add('respuestas', 'Las respuestas llegan después del cierre de la licitación', `Respuestas: ${formatDay(fechas.respuestas)}. Cierre: ${formatDay(fechas.cierre)}.`, 'Respuestas');
  }
  if (fechas.consultas !== null && fechas.respuestas !== null && fechas.respuestas < fechas.consultas) {
    add('orden', 'Las respuestas están antes que las consultas', `Respuestas: ${formatDay(fechas.respuestas)}. Consultas: ${formatDay(fechas.consultas)}.`, 'Respuestas', 'media');
  }
  for (const boleta of input.gestion.boletas.filter((item) => !estaCerrada(item))) {
    const vigente = vigencia(boleta, fechas.cierre);
    if (!vigente || vigente.cumple) continue;
    add(
      `boleta:${boleta.id}`,
      `${nombreBoleta(boleta)} vence antes de la vigencia mínima`,
      `Vence el ${formatDay(vigente.vence)} y las bases piden que siga vigente hasta el ${formatDay(vigente.minima)} (faltan ${-vigente.holgura} días).`,
      nombreBoleta(boleta),
    );
  }
  return found;
}

/** A quote whose offer expires before the close or soon, or that was written at an exchange rate that moved: its prices are not safe to use in the budget. */
export function cotizacionesDesactualizadas(input: RevisionInput): Inconsistencia[] {
  return (input.condiciones ?? [])
    .filter((alerta) => alerta.tipo === 'vence-antes-del-cierre' || alerta.tipo === 'vence-pronto' || alerta.tipo === 'tipo-de-cambio')
    .map((alerta) => {
      const request = input.cotizaciones?.requests.find((item) => item.id === alerta.requestId);
      return base({
        id: `inc:cotizacion:${alerta.id}`,
        gravedad: alerta.tone === 'danger' ? 'alta' : 'media',
        titulo: alerta.texto,
        detalle: alerta.detalle.length > 0 ? alerta.detalle.join(' ') : 'Revisa las condiciones de la cotización antes de usar sus precios.',
        origen: { modulo: 'cotizaciones', ref: request?.name ?? 'Cotización' },
        enlace: paths.cotizaciones(input.projectId),
      });
    });
}

/** The units of the mandante's itemizado against the measured ones, and one material in two units inside one partida. */
export function unidadesMezcladas(input: RevisionInput): Inconsistencia[] {
  const found: Inconsistencia[] = [];
  if (input.licitacion) {
    const items = new Map(input.rows.map((row) => [row.key, row]));
    for (const row of input.licitacion.rows) {
      if (row.title) continue;
      const line = lineOf(row, input.licitacion, items, input.prices);
      if (!line.unitMismatch) continue;
      found.push(
        base({
          id: `inc:unidad-licitacion:${row.id}`,
          gravedad: 'alta',
          titulo: `${row.item ? `${row.item} ` : ''}${row.description || 'Partida de la licitación'}: unidades distintas`,
          detalle: `El mandante pide «${row.unit}» y la partida medida está en «${line.quantityUnit}». El subtotal no se puede comparar hasta convertir una de las dos.`,
          origen: { modulo: 'licitacion', ref: row.item || row.description },
          enlace: paths.licitacion(input.projectId),
        }),
      );
    }
  }
  const items = input.materiales?.items ?? [];
  const conditions = new Map(input.conditions.map((condition) => [condition.id, condition.name]));
  const seen = new Map<string, Set<string>>();
  for (const item of items) {
    const key = `${item.conditionId}|${fold(item.name)}`;
    if (fold(item.name) === '') continue;
    seen.set(key, new Set([...(seen.get(key) ?? []), item.unit]));
  }
  for (const [key, units] of seen) {
    if (units.size < 2) continue;
    const [conditionId = '', nombre = ''] = key.split('|');
    const partida = conditions.get(conditionId) ?? 'una partida';
    found.push(
      base({
        id: `inc:unidad-material:${key}`,
        gravedad: 'media',
        titulo: `«${nombre}» está en ${[...units].join(' y ')} dentro de «${partida}»`,
        detalle: 'Un mismo material en dos unidades dentro de una partida se suma por separado en la lista y se compra mal. Deja una sola unidad.',
        origen: { modulo: 'materiales', ref: partida },
        enlace: paths.materiales(input.projectId),
      }),
    );
  }
  return found;
}

const CON_ARTICULO: Record<string, string> = { espesor: 'el espesor', alto: 'el alto', ancho: 'el ancho', profundidad: 'la profundidad', diámetro: 'el diámetro' };

const DIMENSION_LABEL = (condition: Condition, column: string): string =>
  (DIMENSION_FIELDS[condition.kind].find((field) => field.column === column)?.label ?? 'Dimensión').toLowerCase();

/** An answer of the mandante that changes a dimension of a partida, while the partida still has the old one. */
export function aclaracionesSinAplicar(input: RevisionInput): Inconsistencia[] {
  const found: Inconsistencia[] = [];
  const conditions = new Map(input.conditions.map((condition) => [condition.id, condition]));
  for (const aclaracion of input.aclaraciones.items) {
    aclaracion.links.forEach((link, index) => {
      if (link.applied !== null) return;
      const condition = conditions.get(link.conditionId);
      if (!condition) return;
      const enlace = paths.aclaracion(input.projectId, aclaracion.id);
      const referencia = aclaracion.reference ? `La aclaración ${aclaracion.reference}` : 'Una aclaración';
      if (link.cambio.kind === 'dimension') {
        const actual = condition[link.cambio.column];
        if (actual !== null && Math.abs(actual - link.cambio.to) / link.cambio.to < 0.005) return;
        found.push(
          base({
            id: `inc:aclaracion:${aclaracion.id}:${index}`,
            gravedad: 'alta',
            titulo: `«${condition.name}» no recoge la aclaración ${aclaracion.reference || ''}`.trim(),
            detalle: `${referencia} fija ${CON_ARTICULO[DIMENSION_LABEL(condition, link.cambio.column)] ?? 'la dimensión'} en ${metros(link.cambio.to)} y la partida tiene ${actual === null ? 'ese dato vacío' : metros(actual)}. Las cantidades siguen con el dato anterior.`,
            origen: { modulo: 'pendientes', ref: aclaracion.reference ? `Aclaración ${aclaracion.reference}` : 'Aclaración' },
            enlace,
          }),
        );
      } else {
        found.push(
          base({
            id: `inc:aclaracion:${aclaracion.id}:${index}`,
            gravedad: 'media',
            titulo: `«${condition.name}» espera que midas de nuevo por la aclaración ${aclaracion.reference || ''}`.trim(),
            detalle: `${referencia} cambia el dibujo de esta partida y todavía no la revisas.`,
            origen: { modulo: 'pendientes', ref: aclaracion.reference ? `Aclaración ${aclaracion.reference}` : 'Aclaración' },
            enlace,
          }),
        );
      }
    });
  }
  return found;
}

/** Every rule of the review, in the order the findings are listed before sorting by severity. */
export const REGLAS_INCONSISTENCIA = [
  revisionesSumadas,
  conteosEntreRevisiones,
  aclaracionesSinAplicar,
  espesorVersusVolumen,
  planoVersusMateriales,
  partidasSinPrecio,
  precioLejosDelApu,
  gastosFueraDeRango,
  fechasImposibles,
  cotizacionesDesactualizadas,
  unidadesMezcladas,
] as const;
