import type { Condition, Page, TakeoffResponse } from '../api/types';
import type { AlertaCondicion } from '../cotizaciones/condiciones/alertas';
import type { CotizacionesState } from '../cotizaciones/model';
import type { GestionState } from '../gestion/types';
import type { Currency } from '../itemizado/money';
import type { TenderState } from '../itemizado/licitacion/compute';
import type { Prices } from '../itemizado/prices';
import type { ItemRow } from '../itemizado/rows';
import type { MaterialesState } from '../materiales/store';
import type { AclaracionesState } from '../pendientes/aclaraciones/store';
import type { ApuMap } from '../presupuesto/apu';
import type { PresupuestoSettings } from '../presupuesto/stores';
import type { Day } from '../resumen/days';
import type { Rangos } from './types';

/**
 * Everything the review reads, already read. A module that has nothing for the project is `null` (or empty) and the
 * rules that need it stay quiet: the review never invents a finding about a module nobody used.
 */
export type RevisionInput = {
  projectId: string;
  today: Day;
  rows: readonly ItemRow[];
  conditions: readonly Condition[];
  prices: Prices;
  currency: Currency;
  apus: ApuMap;
  /** Every ready sheet, including the ones a newer revision replaced. */
  pages: readonly Page[];
  /** Ids of the sheets marked as replaced. */
  superseded: readonly string[];
  /** Takeoff of each ready sheet by page id. A sheet that is not here yet is unknown, never empty. */
  takeoffs: ReadonlyMap<string, TakeoffResponse>;
  /** Only what the review reads of the Materiales state (the estimates of Estructura are not part of it). */
  materiales: Pick<MaterialesState, 'items' | 'losses' | 'elements'> | null;
  /** Open alerts that Cotizaciones reads from the notes of each quote (validity, exchange rate). Optional: without them that rule is quiet. */
  condiciones?: readonly AlertaCondicion[];
  cotizaciones: CotizacionesState | null;
  gestion: GestionState | null;
  /** The percentages of the offer, and whether somebody ever saved them (if not, they are the ones the app starts with). */
  presupuesto: { settings: PresupuestoSettings; saved: boolean };
  aclaraciones: AclaracionesState;
  licitacion: TenderState | null;
  rangos: Rangos;
};
