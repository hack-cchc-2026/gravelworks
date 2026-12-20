import type { Condition, ConditionKind, Page, QuantityTotal, TakeoffResponse } from '../api/types';
import { DIMENSION_FIELDS, quantityLabel, type DimensionColumn } from '../conditions/catalog';
import { qkey as specKey } from '../domain/quantityMatrix';
import { measurementReasonText } from '../lib/quantities';

/** What kind of gap a pending is. Each one has its own question. */
export type PendienteKind = 'sin-escala' | 'error' | 'no-medida' | 'sin-medicion';

/** Where to go to fix a pending. `pageId: null` means there is no sheet to open: the list of sheets. */
export type Target = { pageId: string | null; pageName: string | null; conditionId: string | null };

/** One thing that could not be measured or is still undefined, with the question proposed for the mandante. */
export type Pendiente = {
  /** Stable between visits, so what a person saved (edited question, resolved) still points at it. */
  id: string;
  kind: PendienteKind;
  /** The sheet or the partida it is about. */
  title: string;
  /** Why, in the words of `measurementReasonText` ("Falta fijar la escala"). */
  reason: string;
  /** Extra context: the quantities and sheets involved. Empty when there is none. */
  detail: string;
  /** The proposed question, ready to send. */
  question: string;
  targets: Target[];
};

export type DetectInput = {
  pages: readonly Page[];
  conditions: readonly Condition[];
  totals: readonly QuantityTotal[];
  /** Takeoff of each ready sheet by page id. A sheet that is not here yet counts as unknown, never as clean. */
  takeoffs: ReadonlyMap<string, TakeoffResponse>;
};

/** Dimensions each quantity type needs to be measured, by the kind of condition (mirrors the contract). */
export const NEEDS: Record<ConditionKind, Record<string, readonly DimensionColumn[]>> = {
  linear: {
    surfaceAreaSingleSide: ['height_in'],
    surfaceAreaBothSides: ['height_in'],
    surfaceAreaTopOrBottom: ['width_in'],
    surfaceAreaTopAndBottom: ['width_in'],
    surfaceAreaSingleEnd: ['height_in', 'width_in'],
    surfaceAreaBothEnds: ['height_in', 'width_in'],
    surfaceAreaRoundDuct: ['diameter_in'],
    volume: ['width_in', 'height_in'],
  },
  area: { volume: ['height_in'] },
  count: {
    totalHeight: ['height_in'],
    countPerimeter: ['width_in', 'depth_in'],
    surfaceAreaSingleSide: ['width_in', 'height_in'],
    surfaceAreaBothSides: ['width_in', 'height_in'],
    surfaceAreaAllSides: ['width_in', 'depth_in', 'height_in'],
    surfaceAreaTopOrBottom: ['width_in', 'depth_in'],
    surfaceAreaTopAndBottom: ['width_in', 'depth_in'],
    surfaceAreaSingleDepthSide: ['depth_in', 'height_in'],
    surfaceAreaBothDepthSides: ['depth_in', 'height_in'],
    volume: ['width_in', 'height_in', 'depth_in'],
  },
};

const WITH_ARTICLE: Record<string, string> = {
  Espesor: 'el espesor',
  Alto: 'el alto',
  Ancho: 'el ancho',
  Profundidad: 'la profundidad',
  Diámetro: 'el diámetro',
};

const isSet = (value: number | null): boolean => value !== null && value > 0;

/** "A", "A y B", "A, B y C". */
export function joinList(items: readonly string[]): string {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} y ${items[items.length - 1]}`;
}

/** The dimensions ("el alto", "el espesor") that a condition still lacks for the given quantity types. */
export function missingDimensions(condition: Condition, types: readonly string[]): string[] {
  const found = new Set<DimensionColumn>();
  for (const type of types) {
    for (const column of NEEDS[condition.kind][type] ?? []) {
      // A count with no depth takes its width as depth.
      const value = column === 'depth_in' && condition.kind === 'count' ? (condition.depth_in ?? condition.width_in) : condition[column];
      if (!isSet(value)) found.add(column);
    }
  }
  return DIMENSION_FIELDS[condition.kind]
    .filter((field) => found.has(field.column))
    .map((field) => WITH_ARTICLE[field.label] ?? field.label.toLowerCase());
}

const INTERNAL_NAME = /^(.+)-page-(\d+)$/i;

/**
 * How a question to the mandante names a sheet (INI-108). The app names the pages of a PDF «planos-page-3» (the file and
 * the page): the mandante never saw that name, so it reads «la página 3 de «planos»». A sheet with a name of its own
 * («A-102») is «la lámina A-102».
 */
export function sheetForMandante(name: string): string {
  const internal = INTERNAL_NAME.exec(name.trim());
  return internal ? `la página ${internal[2]} de «${internal[1]}»` : `la lámina ${name.trim()}`;
}

function questionFor(reason: string, name: string, sheets: string, dimensions: readonly string[]): string {
  const where = `en ${sheets}`;
  switch (reason) {
    case 'missing_dimension':
      return dimensions.length > 0
        ? `Para medir «${name}» ${where} falta ${joinList(dimensions)}. ¿Pueden indicar ${joinList(dimensions)}?`
        : `Para medir «${name}» ${where} falta una dimensión. ¿Pueden indicar las dimensiones que faltan?`;
    case 'invalid_scale':
    case 'invalid_dpi':
    case 'missing_scale':
      return `Para medir «${name}» ${where} necesitamos confirmar su escala. ¿Pueden indicar la escala de impresión y el tamaño de papel, o una cota de referencia?`;
    case 'invalid_geometry':
      return `La forma dibujada para «${name}» ${where} no es válida y no se pudo medir. ¿Pueden aclarar a qué parte del plano corresponde?`;
    default:
      return `No se pudo medir «${name}» ${where}. ¿Pueden aclarar qué dato falta?`;
  }
}

/**
 * Sheets that are ready, have no scale and something drawn on them, or that failed to process (a failed sheet cannot
 * be opened: its fix is in the list of sheets). Sheets still processing are not pending.
 *
 * A sheet with nothing drawn does not need a scale yet: asking the mandante about every one of them sent questions
 * about the pages of the memoria and about plans nobody was measuring.
 */
function sheetPendientes(pages: readonly Page[], takeoffs: DetectInput['takeoffs']): Pendiente[] {
  const found: Pendiente[] = [];
  for (const page of pages) {
    const drawn = (takeoffs.get(page.id)?.shapes.length ?? 0) > 0;
    if (page.status === 'ready' && page.scale === null && drawn) {
      found.push({
        id: `escala:${page.id}`,
        kind: 'sin-escala',
        title: `Hoja ${page.name}`,
        reason: measurementReasonText('missing_scale'),
        detail: '',
        // Asks for the scale without saying the sheet has none: most sheets print it, it just is not set in the app yet.
        question: `¿Pueden confirmar la escala de ${sheetForMandante(page.name)}, con el tamaño de papel en que se imprime, o indicar una cota de referencia?`,
        targets: [{ pageId: page.id, pageName: page.name, conditionId: null }],
      });
    } else if (page.status === 'failed') {
      found.push({
        id: `error:${page.id}`,
        kind: 'error',
        title: `Hoja ${page.name}`,
        reason: 'No se pudo procesar la hoja',
        detail: '',
        question: `No pudimos abrir ${sheetForMandante(page.name)}. ¿Pueden enviar el plano de nuevo, en PDF o con mejor calidad?`,
        targets: [{ pageId: null, pageName: page.name, conditionId: null }],
      });
    }
  }
  return found;
}

/** Quantities that came back null, grouped by partida and reason. */
function unmeasuredPendientes(input: DetectInput): Pendiente[] {
  const readyPages = input.pages.filter((page) => page.status === 'ready');
  const found: Pendiente[] = [];

  for (const condition of input.conditions) {
    const byReason = new Map<string, { pages: Page[]; qkeys: Set<string> }>();
    for (const page of readyPages) {
      const takeoff = input.takeoffs.get(page.id);
      // A sheet where the partida has no shapes has nothing to measure, whatever its scale says.
      if (!takeoff?.shapes.some((shape) => shape.condition_id === condition.id)) continue;
      for (const measurement of takeoff.measurements) {
        if (measurement.condition_id !== condition.id || measurement.value !== null) continue;
        const reason = measurement.reason ?? '';
        // Already asked as «¿Pueden confirmar la escala de la lámina …?»: one question, not one per partida.
        if (reason === 'missing_scale' && page.scale === null) continue;
        const group = byReason.get(reason) ?? { pages: [], qkeys: new Set<string>() };
        if (!group.pages.includes(page)) group.pages.push(page);
        group.qkeys.add(measurement.qkey);
        byReason.set(reason, group);
      }
    }

    for (const [reason, group] of byReason) {
      const specs = condition.quantities.filter((spec) => group.qkeys.has(specKey(spec)));
      const sheetNames = group.pages.map((page) => page.name);
      const dimensions = reason === 'missing_dimension' ? missingDimensions(condition, specs.map((spec) => spec.type)) : [];
      const reasonText =
        dimensions.length > 0 ? `Falta ${joinList(dimensions)}` : measurementReasonText(reason === '' ? null : reason);
      found.push({
        id: `cantidad:${condition.id}:${reason}`,
        kind: 'no-medida',
        title: condition.name,
        reason: reasonText,
        detail: `${joinList(specs.map((spec) => quantityLabel(spec.type)))} en ${joinList(sheetNames)}`,
        question: questionFor(reason, condition.name, joinList(group.pages.map((page) => sheetForMandante(page.name))), dimensions),
        targets: group.pages.map((page) => ({ pageId: page.id, pageName: page.name, conditionId: condition.id })),
      });
    }
  }
  return found;
}

/** Partidas with no measurement at all: no sheet has a measured or unmeasured quantity of them. */
function withoutMeasurements(input: DetectInput): Pendiente[] {
  const firstReady = input.pages.find((page) => page.status === 'ready');
  const found: Pendiente[] = [];
  for (const condition of input.conditions) {
    if (condition.quantities.length === 0) continue;
    const untouched = condition.quantities.every((spec) => {
      const total = input.totals.find((t) => t.condition_id === condition.id && t.qkey === specKey(spec));
      return !total || (total.measured_pages === 0 && total.unmeasured_pages === 0);
    });
    if (!untouched) continue;
    found.push({
      id: `sin-medir:${condition.id}`,
      kind: 'sin-medicion',
      title: condition.name,
      reason: 'Sin ninguna medición',
      detail: '',
      question: `La partida «${condition.name}» no tiene ninguna medición. ¿Pueden confirmar si va en este proyecto y en qué hojas?`,
      targets: [{ pageId: firstReady?.id ?? null, pageName: firstReady?.name ?? null, conditionId: firstReady ? condition.id : null }],
    });
  }
  return found;
}

/**
 * Everything that could not be measured or is not defined yet: sheets with no scale, sheets that failed,
 * partidas whose quantities came back null (with the reason) and partidas with no measurement at all.
 * Pure: the same input gives the same list, so fixing something in the editor makes its pending disappear.
 */
export function detectPendientes(input: DetectInput): Pendiente[] {
  const conditions = [...input.conditions].sort((a, b) => a.sort_index - b.sort_index);
  const pages = [...input.pages].sort((a, b) => a.page_number - b.page_number);
  const sorted = { ...input, pages, conditions };
  return [...sheetPendientes(pages, input.takeoffs), ...unmeasuredPendientes(sorted), ...withoutMeasurements(sorted)];
}
