import { POR_VENCER_DIAS } from './alertas';
import { diffDays, formatDay, relativeDay, type Day } from './dates';
import type { Estado, Tarea } from './types';

/** How a date reads next to a task: late, about to expire, or just a date. */
export function plazo(tarea: Tarea, today: Day): { text: string; tone: 'late' | 'soon' | 'none' } | null {
  if (tarea.fecha === null) return null;
  const date = formatDay(tarea.fecha);
  if (tarea.estado === 'entregada') return { text: date, tone: 'none' };
  const dias = diffDays(today, tarea.fecha);
  if (dias < 0) return { text: `${date}, vencida ${relativeDay(today, tarea.fecha)}`, tone: 'late' };
  return { text: `${date}, ${relativeDay(today, tarea.fecha)}`, tone: dias <= POR_VENCER_DIAS ? 'soon' : 'none' };
}

const ESTADO_BADGE: Record<Estado, string> = {
  pendiente: 'gw-badge gw-badge--outline',
  solicitada: 'gw-badge gw-badge--info',
  acuso: 'gw-badge gw-badge--warning',
  'en-curso': 'gw-badge',
  entregada: 'gw-badge gw-badge--success',
  bloqueada: 'gw-badge gw-badge--danger',
};

/** How the state of a task looks as a badge. «Acusó recibo» is amber and «Entregada» is green: never the same. */
export function estadoBadgeClass(estado: Estado): string {
  return ESTADO_BADGE[estado];
}

