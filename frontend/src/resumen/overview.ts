import type { LiveManifest, RevisionStatus, RevisionSummary } from '../api/cubicacion';
import { decimalToNumber, type ItemOut } from '../api/estudio';
import type { BudgetOut } from '../api/propuesta';
import type { Condition, Page, TakeoffResponse } from '../api/types';
import type { Currency } from '../itemizado/money';
import type { Prices } from '../itemizado/prices';
import type { ItemRow } from '../itemizado/rows';
import type { TenderState } from '../itemizado/licitacion/compute';
import { alertTotal, buildAlerts, type Alert, type RevisionCounts } from './alerts';
import { calcularAvance, cuentasDeMateriales, cuentasDePrecios, type AvanceDelEstudio, type AvanceStudyInput } from './avance';
import type { QuoteItem } from '../cotizaciones/model';
import type { MaterialListLine } from '../materiales/materialLines';
import type { Day } from './days';
import {
  activeBudgetRows,
  latestRevisionOf,
  licitarProgress,
  medirProgress,
  presupuestarProgress,
  readyDrawingCount,
  studyCubicacionProgress,
  studyPresupuestarProgress,
  type LicitarProgress,
  type MedirProgress,
  type PresupuestarProgress,
} from './progress';
import { sheetsWithNewRevision } from './revisions';
import type { Snapshot } from './snapshot';
import type { AclaracionesData } from './sources/aclaraciones';
import type { ConsultasData } from './sources/consultas';
import type { CotizacionesData } from './sources/cotizaciones';
import type { FrenteData } from './sources/modulos';
import type { Cifras } from '../entregables/model';
import { flujoFigures, type FlujoFigures, type FlujoInput } from './flujoFigures';
import type { EntregablesData } from './sources/entregables';
import type { GestionData } from './sources/gestion';
import type { PresupuestoData } from './sources/presupuesto';
import { makeBar } from './types';
import { upcomingItems, type UpcomingItem } from './upcoming';

/** Real backend study figures already known for the project, used by EstudioSection and ResumenScreen. */
export type StudyOverviewSummary = {
  totalItems: number;
  quantifiedItems: number;
  valuedItems: number;
  latestRevision: { number: number; status: RevisionStatus } | null;
  readyDrawings: number;
  totalAmount: { amount: number; currency: Currency } | null;
};

/** Everything the summary reads. A module that is not there is `null`, and what depends on it is left out. */
export type OverviewInput = {
  projectId: string;
  today: Day;
  /** Every sheet of the project, whatever its state. */
  pages: readonly Page[];
  /** Ready sheets that no newer revision replaced, and their takeoffs. */
  sheets: readonly Page[];
  takeoffs: ReadonlyMap<string, TakeoffResponse>;
  conditions: readonly Condition[];
  rows: readonly ItemRow[];
  prices: Prices;
  currency: Currency;
  superseded: readonly string[];
  /** Backend study data (contract 03/04): partidas, cubicación revisions, working budget, live manifest. */
  studyItems?: readonly ItemOut[];
  revisions?: readonly RevisionSummary[];
  studyBudget?: BudgetOut | null;
  manifest?: LiveManifest | null;
  gestion: GestionData | null;
  cotizaciones: CotizacionesData | null;
  /** Optional: without it the summary has no alert about the deliverables. */
  entregables?: EntregablesData | null;
  /** The figures of the head of Entregables. Optional: without them the summary has no Entregables card. */
  entregablesCifras?: Cifras | null;
  /** The contract of the Flujo de caja tab. Optional: without it the summary has no Flujo de caja card. */
  flujo?: FlujoInput | null;
  aclaraciones: AclaracionesData | null;
  presupuesto: PresupuestoData | null;
  licitacion: TenderState | null;
  /** What the review found. Optional: without it the summary has no alert about the review. */
  revision?: RevisionCounts | null;
  /** What «Avance del estudio» reads besides the above. Optional: without it, those fronts say «Sin iniciar». */
  estudio?: {
    apuKeys: ReadonlySet<string>;
    /** Keys of the rows whose price has support other than an APU: a quote, or similar projects. */
    respaldos: readonly ReadonlySet<string>[];
    consultas: ConsultasData | null;
    /** The materials list as the Materiales tab builds it, and the items already asked in Cotizaciones. */
    materialLines: readonly MaterialListLine[];
    pedidos: readonly QuoteItem[];
    gastos: FrenteData | null;
    notas: FrenteData | null;
  };
  /** Open alerts from the notes of the quotes. Optional: without it the summary has no line about them. */
  condiciones?: { count: number; danger: boolean } | null;
};

export type Overview = {
  medir: MedirProgress | null;
  presupuestar: PresupuestarProgress | null;
  licitar: LicitarProgress | null;
  upcoming: UpcomingItem[];
  alerts: Alert[];
  alertCount: number;
  /** Ready sheets, to show their thumbnails. */
  readySheets: Page[];
  /** Whether there is something to see in 3D: at least one ready sheet. */
  has3d: boolean;
  /** Ready out of the total and overdue; `null` while the list is empty (the card asks to load it). */
  entregables: Cifras | null;
  /** `null` while there is no contract (the card says what is missing). */
  flujo: FlujoFigures | null;
  /** How far each front and each area of the study is. */
  avance: AvanceDelEstudio;
  /** Real study figures from the backend (`null` when the project has no study data yet). */
  studySummary: StudyOverviewSummary | null;
  snapshot: Snapshot;
};

export function buildOverview(input: OverviewInput): Overview {
  const studyItems = input.studyItems ?? [];
  const revisions = input.revisions ?? [];
  const studyBudget = input.studyBudget ?? null;
  const manifest = input.manifest ?? null;

  const manualMedir = medirProgress(input.sheets, input.takeoffs, input.conditions);
  const studyCub = studyCubicacionProgress(studyItems, revisions, manifest);
  const medir: MedirProgress | null = manualMedir
    ? { ...manualMedir, study: studyCub }
    : studyCub
      ? { sheets: studyCub.quantified, source: 'study', byKind: [], study: studyCub }
      : null;

  const manualPresupuestar = presupuestarProgress(input.rows, input.prices, input.currency, input.presupuesto);
  const studyPresupuestar = studyPresupuestarProgress(studyItems, studyBudget);
  const useStudyBudget =
    studyPresupuestar !== null &&
    (manualPresupuestar === null || (manualPresupuestar.priced.done === 0 && studyPresupuestar.priced.done > 0));
  const presupuestar = useStudyBudget ? studyPresupuestar : manualPresupuestar;

  const licitar = licitarProgress({
    gestion: input.gestion,
    cotizaciones: input.cotizaciones,
    aclaraciones: input.aclaraciones,
    licitacion: input.licitacion,
    rows: input.rows,
    prices: input.prices,
  });

  const sinPrecio =
    useStudyBudget && studyPresupuestar
      ? studyPresupuestar.priced.total - studyPresupuestar.priced.done
      : input.rows.length > 0
        ? input.rows.filter((row) => input.prices[row.key] === undefined).length
        : null;
  const revisionNueva = input.pages.length > 0 ? sheetsWithNewRevision(input.pages.filter((page) => page.status === 'ready'), input.superseded).length : null;
  const alerts = buildAlerts({ projectId: input.projectId, gestion: input.gestion, cotizaciones: input.cotizaciones, entregables: input.entregables, revision: input.revision, sinPrecio, revisionNueva, condiciones: input.condiciones }, input.today);
  const readySheets = input.pages.filter((page) => page.status === 'ready');
  const { precios, respaldadas } = cuentasDePrecios(input.rows, input.prices, input.estudio?.apuKeys ?? new Set(), input.estudio?.respaldos ?? []);
  const { materiales, cotizadas } = cuentasDeMateriales(input.estudio?.materialLines ?? [], input.estudio?.pedidos ?? []);

  const latestRevision = latestRevisionOf(revisions);
  const readyDrawings = readyDrawingCount(manifest);
  const activeRows = activeBudgetRows(studyItems, studyBudget);
  const backedStudy = makeBar(activeRows.filter((row) => row.price !== null && row.subtotal !== null).length, activeRows.length);
  const studyAvance: AvanceStudyInput | null =
    studyCub || latestRevision || readyDrawings > 0 || studyPresupuestar
      ? {
          quantified: studyCub?.quantified ?? null,
          latestRevision,
          readyDrawings,
          valued: studyPresupuestar?.priced ?? null,
          backed: backedStudy,
        }
      : null;

  const avance = calcularAvance({
    projectId: input.projectId,
    today: input.today,
    cubicaciones: manualMedir?.sheets ?? null,
    precios,
    respaldadas,
    materiales,
    cotizadas,
    cotizaciones: input.cotizaciones,
    gestion: input.gestion,
    entregables: input.entregables ?? null,
    consultas: input.estudio?.consultas ?? null,
    aclaraciones: input.aclaraciones,
    gastos: input.estudio?.gastos ?? null,
    notas: input.estudio?.notas ?? null,
    study: studyAvance,
  });

  const studyTotal = studyBudget ? decimalToNumber(studyBudget.total ?? studyBudget.direct_cost) : null;
  const studySummary: StudyOverviewSummary | null =
    studyItems.length > 0 || latestRevision !== null || studyBudget !== null || readyDrawings > 0
      ? {
          totalItems: studyItems.length || (studyBudget?.items.length ?? 0),
          quantifiedItems: studyCub?.quantified.done ?? 0,
          valuedItems: studyPresupuestar?.priced.done ?? 0,
          latestRevision,
          readyDrawings,
          totalAmount: studyBudget && studyTotal !== null && (studyPresupuestar?.priced.done ?? 0) > 0 ? { amount: studyTotal, currency: studyBudget.currency } : null,
        }
      : null;

  return {
    medir,
    presupuestar,
    licitar,
    upcoming: upcomingItems(input.gestion, input.projectId, input.today),
    alerts,
    alertCount: alertTotal(alerts),
    readySheets,
    has3d: readySheets.length > 0,
    entregables: input.entregablesCifras ?? null,
    flujo: input.flujo ? flujoFigures(input.flujo) : null,
    avance,
    studySummary,
    snapshot: {
      sheets: manualMedir?.sheets.total ?? null,
      medir: medir?.sheets ?? null,
      presupuestar: presupuestar?.priced ?? null,
      precios: useStudyBudget ? (studyPresupuestar?.priced ?? precios) : precios,
      respaldadas: useStudyBudget ? (backedStudy ?? respaldadas) : respaldadas,
      materiales: materiales.bar,
      faltanMateriales: materiales.faltan,
      cotizadas,
      sinPrecio,
      revisionNueva,
    },
  };
}
