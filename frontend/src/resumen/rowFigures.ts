import type { Day } from './days';
import { buildAlerts, alertTotal, type Alert } from './alerts';
import { stageBars, licitarProgress, type StageBars } from './progress';
import { readSnapshot } from './snapshot';
import { cotizacionesSource } from './sources/cotizaciones';
import { entregablesSource } from './sources/entregables';
import { gestionSource, type GestionData } from './sources/gestion';
import { nextDate, type NextDate } from './upcoming';

/** What the list of projects shows of one project. Everything comes from the browser: nothing is asked to the backend. */
export type RowFigures = {
  bars: StageBars;
  sheets: number | null;
  next: NextDate | null;
  alerts: Alert[];
  alertCount: number;
  gestion: GestionData | null;
};

export function rowFigures(projectId: string, today: Day): RowFigures {
  const snapshot = readSnapshot(projectId);
  const gestion = gestionSource.read(projectId);
  const cotizaciones = cotizacionesSource.read(projectId);
  const entregables = entregablesSource.read(projectId);
  const licitar = gestion ? licitarProgress({ gestion, cotizaciones: null, aclaraciones: null, licitacion: null, rows: null, prices: {} }) : null;
  const alerts = buildAlerts({ projectId, gestion, cotizaciones, entregables, sinPrecio: snapshot?.sinPrecio ?? null, revisionNueva: snapshot?.revisionNueva ?? null }, today);
  return {
    bars: {
      ...stageBars(null, null, licitar),
      medir: snapshot?.medir ?? null,
      presupuestar: snapshot?.presupuestar ?? null,
    },
    sheets: snapshot?.sheets ?? null,
    next: nextDate(gestion, today),
    alerts,
    alertCount: alertTotal(alerts),
    gestion,
  };
}

