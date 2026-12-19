import { diffDays, type Day } from '../gestion/dates';
import type { Accion, Prioridad } from './types';

/** Sube con la urgencia, el impacto en pesos y si bloquea la oferta. */
export function puntaje(accion: Pick<Accion, 'vence' | 'impacto' | 'bloquea'>, hoy: Day): number {
  let puntos = 0;
  if (accion.vence !== undefined) {
    const dias = diffDays(hoy, accion.vence);
    puntos += dias < 0 ? 4 : dias <= 2 ? 3 : dias <= 7 ? 2 : dias <= 15 ? 1 : 0;
  }
  const monto = accion.impacto?.monto ?? 0;
  puntos += monto >= 5_000_000 ? 2 : monto >= 1_000_000 ? 1 : 0;
  if (accion.bloquea) puntos += 3;
  return puntos;
}

export function prioridadDe(accion: Pick<Accion, 'vence' | 'impacto' | 'bloquea'>, hoy: Day): Prioridad {
  const puntos = puntaje(accion, hoy);
  return puntos >= 5 ? 1 : puntos >= 3 ? 2 : 3;
}

export const PRIORIDAD_LABEL: Record<Prioridad, string> = { 1: 'Urgente', 2: 'Importante', 3: 'Cuando puedas' };

/** Primero la prioridad, después el plazo más cercano, después el puntaje. */
export function compararAcciones(a: Accion, b: Accion, hoy: Day): number {
  if (a.prioridad !== b.prioridad) return a.prioridad - b.prioridad;
  const venceA = a.vence ?? '9999-12-31';
  const venceB = b.vence ?? '9999-12-31';
  if (venceA !== venceB) return venceA < venceB ? -1 : 1;
  return puntaje(b, hoy) - puntaje(a, hoy) || a.id.localeCompare(b.id);
}
