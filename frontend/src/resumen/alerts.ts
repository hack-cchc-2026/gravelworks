import { alertasBoletas, type AlertaBoletaKind } from '../boleta/alertas';
import { diffDays, type Day } from './days';
import { resumenLinks } from './links';
import { entregablesVencidos, type EntregablesData } from './sources/entregables';
import { inviteesSinRespuesta, type CotizacionesData } from './sources/cotizaciones';
import { isEntregada, type GestionData } from './sources/gestion';

/** A task due in this many days or fewer, and not delivered, is about to expire. */
export const POR_VENCER_DIAS = 3;

export type AlertKind = AlertaBoletaKind | 'vencidas' | 'por-vencer' | 'sin-precio' | 'sin-respuesta' | 'revision-nueva' | 'entregables-vencidos' | 'condiciones' | 'revision';

export type Alert = {
  kind: AlertKind;
  tone: 'danger' | 'warning';
  /** How many things it is about. Always above zero: a group with none is not an alert. */
  count: number;
  text: string;
  /** The tab where it is solved. */
  to: string;
};

/** What the review of the project counts: the inconsistencies (and how many are serious) and the open assumptions. */
export type RevisionCounts = { inconsistencias: number; altas: number; supuestos: number };

export type AlertInput = {
  projectId: string;
  gestion: GestionData | null;
  cotizaciones: CotizacionesData | null;
  /** The deliverables of the bases. Optional: a caller that does not read them just has no alert about them. */
  entregables?: EntregablesData | null;
  /** What the review found, or `null` when it is not known. Optional: a caller that does not read it just has no alert about it. */
  revision?: RevisionCounts | null;
  /** Partidas without a unit price. `null` when the itemizado is not known. */
  sinPrecio: number | null;
  /** Sheets that a newer revision overtook. `null` when the sheets are not known. */
  revisionNueva: number | null;
  /** Open alerts from the notes of the quotes. Optional: without it there is no line about them. */
  condiciones?: { count: number; danger: boolean } | null;
};

const n = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

/** Overdue, about to expire, partidas without price, invitees without answer and sheets with a new revision. A group with nothing in it is left out. */
export function buildAlerts({ projectId, gestion, cotizaciones, entregables = null, revision = null, sinPrecio, revisionNueva, condiciones = null }: AlertInput, today: Day): Alert[] {
  const alerts: Alert[] = [];
  if (gestion) {
    const open = gestion.tareas.filter((tarea) => tarea.fecha !== null && !isEntregada(tarea));
    const late = open.filter((tarea) => (tarea.fecha as Day) < today).length;
    const soon = open.filter((tarea) => {
      const left = diffDays(today, tarea.fecha as Day);
      return left >= 0 && left <= POR_VENCER_DIAS;
    }).length;
    const to = resumenLinks.gestion(projectId);
    if (late > 0) alerts.push({ kind: 'vencidas', tone: 'danger', count: late, text: `${n(late, 'tarea vencida', 'tareas vencidas')}`, to });
    if (soon > 0) alerts.push({ kind: 'por-vencer', tone: 'warning', count: soon, text: `${n(soon, 'tarea vence', 'tareas vencen')} en ${POR_VENCER_DIAS} días o menos`, to });
    alerts.push(...alertasDeBoletas(gestion, to, today));
  }
  const sinEntregar = entregables ? entregablesVencidos(entregables, today) : 0;
  if (sinEntregar > 0) {
    alerts.push({ kind: 'entregables-vencidos', tone: 'danger', count: sinEntregar, text: n(sinEntregar, 'entregable vencido', 'entregables vencidos'), to: resumenLinks.entregables(projectId) });
  }
  if (sinPrecio !== null && sinPrecio > 0) {
    alerts.push({ kind: 'sin-precio', tone: 'warning', count: sinPrecio, text: `${n(sinPrecio, 'fila del itemizado sin precio', 'filas del itemizado sin precio')}`, to: resumenLinks.itemizado(projectId) });
  }
  const waiting = cotizaciones ? inviteesSinRespuesta(cotizaciones, today) : 0;
  if (waiting > 0) {
    alerts.push({ kind: 'sin-respuesta', tone: 'warning', count: waiting, text: `${n(waiting, 'invitado sin respuesta', 'invitados sin respuesta')}`, to: resumenLinks.cotizaciones(projectId) });
  }
  if (condiciones && condiciones.count > 0) {
    const text = n(condiciones.count, 'alerta en las condiciones de cotizaciones', 'alertas en las condiciones de cotizaciones');
    alerts.push({ kind: 'condiciones', tone: condiciones.danger ? 'danger' : 'warning', count: condiciones.count, text, to: resumenLinks.cotizaciones(projectId) });
  }
  if (revisionNueva !== null && revisionNueva > 0) {
    alerts.push({ kind: 'revision-nueva', tone: 'warning', count: revisionNueva, text: `${n(revisionNueva, 'hoja con revisión nueva', 'hojas con revisión nueva')}`, to: resumenLinks.versiones(projectId) });
  }
  if (revision && revision.inconsistencias + revision.supuestos > 0) {
    const parts = [
      revision.inconsistencias > 0 ? n(revision.inconsistencias, 'inconsistencia', 'inconsistencias') : null,
      revision.supuestos > 0 ? n(revision.supuestos, 'supuesto abierto', 'supuestos abiertos') : null,
    ].filter((part) => part !== null);
    alerts.push({
      kind: 'revision',
      tone: revision.altas > 0 ? 'danger' : 'warning',
      count: revision.inconsistencias + revision.supuestos,
      text: `Revisión: ${parts.join(' y ')}`,
      to: resumenLinks.revision(projectId),
    });
  }
  return alerts;
}

/** One line per kind of alert of the boletas de garantía, with how many boletas it is about. */
function alertasDeBoletas(gestion: GestionData, to: string, today: Day): Alert[] {
  const found = alertasBoletas(gestion.boletas, gestion.fechas.cierre, today);
  const texts: Record<AlertaBoletaKind, [string, string]> = {
    'boleta-vigencia': ['boleta vence antes de la vigencia mínima', 'boletas vencen antes de la vigencia mínima'],
    'boleta-vence': ['boleta vence en 15 días o menos sin extensión pedida', 'boletas vencen en 15 días o menos sin extensión pedida'],
    'boleta-extension-sin-documento': ['extensión aprobada sin su documento', 'extensiones aprobadas sin su documento'],
  };
  return (Object.keys(texts) as AlertaBoletaKind[]).flatMap((kind): Alert[] => {
    const own = found.filter((alerta) => alerta.kind === kind);
    if (own.length === 0) return [];
    const tone = own.some((alerta) => alerta.tone === 'danger') ? 'danger' : 'warning';
    return [{ kind, tone, count: own.length, text: n(own.length, texts[kind][0], texts[kind][1]), to }];
  });
}

export const alertTotal = (alerts: readonly Alert[]): number => alerts.reduce((sum, alert) => sum + alert.count, 0);
