import type { LiveManifest, RevisionStatus, RevisionSummary } from '../api/cubicacion';
import { decimalToNumber, type ItemOut } from '../api/estudio';
import type { BudgetOut } from '../api/propuesta';
import type { Condition, ConditionKind, Page, TakeoffResponse } from '../api/types';
import { computeLines } from './licitacionLines';
import type { Currency } from '../itemizado/money';
import type { Prices } from '../itemizado/prices';
import { summarize, type ItemRow } from '../itemizado/rows';
import type { TenderState } from '../itemizado/licitacion/compute';
import { isDxfDocument } from '../screens/supportingSheets';
import { isArchiveNoise } from '../upload/PackagePanel';
import type { AclaracionesData } from './sources/aclaraciones';
import { itemsPriced, type CotizacionesData } from './sources/cotizaciones';
import { isEntregada, type GestionData } from './sources/gestion';
import { detailedGgPercent } from '../gastos/model';
import { summarizeOffer } from '../presupuesto/summary';
import type { PresupuestoData } from './sources/presupuesto';
import { makeBar, percentOf, type Bar, type StageId } from './types';

// All of this is pure: it takes what the modules already computed or saved and counts. Nothing here measures or prices.
// The summary and the list of projects call the same functions, so their numbers always agree.

export type StudyCubicacionProgress = {
  /** Study partidas with a quantity (`review.quantity !== null`), out of all study partidas. */
  quantified: Bar;
  /** Study partidas with professional approval (`review.approval === 'aprobado'`). */
  approved: number;
  /** Latest cubicación revision of the project, when there is one. */
  latestRevision: { number: number; status: RevisionStatus } | null;
  /** Ready drawing documents in the live manifest (including DXF). */
  readyDrawings: number;
};

export type MedirProgress = {
  /** Ready sheets with at least one measurement (or study partidas with a quantity when there are no sheets). */
  sheets: Bar;
  /** Whether `sheets` counts manual pages (`'sheets'`) or study partidas (`'study'`). */
  source?: 'sheets' | 'study';
  /** Measurements (shapes) by the kind of their partida, only the kinds that have some. */
  byKind: { kind: ConditionKind; count: number }[];
  /** Cubicación progress from the study (`GET /study/items`, revisions, manifest), when present. */
  study?: StudyCubicacionProgress | null;
};

/** Highest-numbered revision of the project, or `null` when there are none. */
export function latestRevisionOf(revisions: readonly RevisionSummary[]): { number: number; status: RevisionStatus } | null {
  if (revisions.length === 0) return null;
  const latest = revisions.reduce((best, item) => (item.revision_number > best.revision_number ? item : best));
  return { number: latest.revision_number, status: latest.status };
}

/** Ready drawing documents in the live manifest (PDF or CAD/DXF), ignoring macOS archive noise. */
export function readyDrawingCount(manifest: LiveManifest | null | undefined): number {
  if (!manifest || manifest.state === 'empty') return 0;
  return manifest.documents.filter(
    (doc) => !isArchiveNoise(doc.path) && doc.state === 'ready' && (doc.role === 'drawing' || isDxfDocument(doc)),
  ).length;
}

/** `null` when the study has no partidas imported yet. */
export function studyCubicacionProgress(
  studyItems: readonly ItemOut[],
  revisions: readonly RevisionSummary[],
  manifest: LiveManifest | null | undefined,
): StudyCubicacionProgress | null {
  const quantified = makeBar(studyItems.filter((item) => item.review.quantity !== null).length, studyItems.length);
  if (!quantified) return null;
  const approved = studyItems.filter((item) => item.review.approval === 'aprobado').length;
  return {
    quantified,
    approved,
    latestRevision: latestRevisionOf(revisions),
    readyDrawings: readyDrawingCount(manifest),
  };
}

/** `null` when there are no ready sheets: nothing to measure yet. A sheet whose takeoff is not here counts as not measured. */
export function medirProgress(
  pages: readonly Page[],
  takeoffs: ReadonlyMap<string, TakeoffResponse>,
  conditions: readonly Condition[],
): MedirProgress | null {
  const kindOf = new Map(conditions.map((condition) => [condition.id, condition.kind]));
  const counts = new Map<ConditionKind, number>();
  let measured = 0;
  for (const page of pages) {
    const shapes = takeoffs.get(page.id)?.shapes ?? [];
    if (shapes.length > 0) measured += 1;
    for (const shape of shapes) {
      const kind = kindOf.get(shape.condition_id);
      if (kind) counts.set(kind, (counts.get(kind) ?? 0) + 1);
    }
  }
  const sheets = makeBar(measured, pages.length);
  if (!sheets) return null;
  const order: ConditionKind[] = ['linear', 'area', 'count'];
  return { sheets, source: 'sheets', byKind: order.flatMap((kind) => (counts.has(kind) ? [{ kind, count: counts.get(kind) ?? 0 }] : [])) };
}

export type PresupuestarProgress = {
  /** Partidas (rows of the itemizado) with a unit price, out of all of them. */
  priced: Bar;
  /** Whether `priced` and totals come from the manual itemizado or the server working budget (`'study'`). */
  source?: 'itemizado' | 'study';
  /** Direct cost of what has quantity and price. `null` while no row has both: a total of zero would be false. */
  total: { amount: number; currency: Currency; partial: boolean } | null;
  /** Partidas with an APU written, when the Presupuesto module has any. */
  apuRows: number | null;
  /** The offer with gastos generales, utilidades, imprevistos and IVA, when the Presupuesto module has been used. */
  offer: { total: number; currency: Currency; partial: boolean } | null;
};

/** Study partidas that belong to the offer (excludes `excluido` and `no_considerado`). */
export function activeBudgetRows(studyItems: readonly ItemOut[], budget: BudgetOut | null) {
  const rows = budget
    ? budget.items
    : studyItems.map((item) => ({ item, pricing: null, price: null, unit_price: null, subtotal: null, issue: null }));
  const active = rows.filter((row) => row.item.review.inclusion !== 'excluido' && row.item.review.inclusion !== 'no_considerado');
  return active.length > 0 ? active : rows;
}

/**
 * Progress of the server-side working budget (`GET /study/budget`). Never computes totals on the client: parses the
 * server's decimal strings only for display.
 */
export function studyPresupuestarProgress(
  studyItems: readonly ItemOut[],
  budget: BudgetOut | null,
): PresupuestarProgress | null {
  const active = activeBudgetRows(studyItems, budget);
  const valued = active.filter((row) => row.subtotal !== null).length;
  const priced = makeBar(valued, active.length);
  if (!priced) return null;
  const partial = valued < active.length;
  const currency: Currency = budget?.currency ?? 'CLP';
  const directCost = budget ? decimalToNumber(budget.direct_cost) : null;
  const offerTotal = budget ? decimalToNumber(budget.total) : null;
  return {
    priced,
    source: 'study',
    total: budget && directCost !== null && valued > 0 ? { amount: directCost, currency, partial } : null,
    apuRows: null,
    offer: budget && offerTotal !== null && valued > 0 ? { total: offerTotal, currency, partial } : null,
  };
}

export function presupuestarProgress(
  rows: readonly ItemRow[],
  prices: Prices,
  currency: Currency,
  presupuesto: PresupuestoData | null = null,
): PresupuestarProgress | null {
  const priced = makeBar(rows.filter((row) => prices[row.key] !== undefined).length, rows.length);
  if (!priced) return null;
  const summary = summarize(rows, prices);
  const contributing = rows.length - summary.pendingRows - summary.unpricedRows;
  return {
    priced,
    source: 'itemizado',
    total: contributing > 0 ? { amount: summary.directCost, currency, partial: summary.pendingRows + summary.unpricedRows > 0 } : null,
    apuRows: presupuesto && presupuesto.apuRows > 0 ? presupuesto.apuRows : null,
    offer:
      presupuesto && contributing > 0
        ? { total: summarizeOffer(summary.directCost, presupuesto.settings, currency, presupuesto.gastos ? detailedGgPercent(presupuesto.gastos, summary.directCost, currency) : null).total, currency, partial: summary.pendingRows + summary.unpricedRows > 0 }
        : null,
  };
}

export type LicitarProgress = {
  /** Items asked in Cotizaciones that have a price from at least one invitee. */
  cotizaciones: Bar | null;
  /** Aclaraciones of the mandante that are still open. `null` when there are none registered. */
  aclaracionesAbiertas: number | null;
  /** Tasks of Gestión that were delivered. */
  tareas: Bar | null;
  /** Rows of the mandante's itemizado that already add to the offer. */
  licitacion: Bar | null;
};

export type LicitarInput = {
  gestion: GestionData | null;
  cotizaciones: CotizacionesData | null;
  aclaraciones: AclaracionesData | null;
  licitacion: TenderState | null;
  rows: readonly ItemRow[] | null;
  prices: Prices;
};

/** `null` when no module of the stage has anything: the block does not show. */
export function licitarProgress({ gestion, cotizaciones, aclaraciones, licitacion, rows, prices }: LicitarInput): LicitarProgress | null {
  const quotes = cotizaciones ? itemsPriced(cotizaciones) : null;
  const tender = licitacion && rows ? computeLines(licitacion, rows, prices) : null;
  const result: LicitarProgress = {
    cotizaciones: quotes ? makeBar(quotes.priced, quotes.items) : null,
    aclaracionesAbiertas: aclaraciones && aclaraciones.total > 0 ? aclaraciones.open : null,
    tareas: gestion ? makeBar(gestion.tareas.filter(isEntregada).length, gestion.tareas.length) : null,
    licitacion: tender ? makeBar(tender.priced - tender.unlinked - tender.incomplete, tender.priced) : null,
  };
  return Object.values(result).every((value) => value === null) ? null : result;
}

/** The share a project shows for each stage, in the rows of the list: one measure per stage, the same one the summary leads with. */
export type StageBars = Record<StageId, Bar | null>;

export function stageBars(medir: MedirProgress | null, presupuestar: PresupuestarProgress | null, licitar: LicitarProgress | null): StageBars {
  return { medir: medir?.sheets ?? null, presupuestar: presupuestar?.priced ?? null, licitar: licitar?.tareas ?? null };
}

export { percentOf };
