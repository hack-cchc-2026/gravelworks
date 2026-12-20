import { alertasBoletas, type AlertaBoletaKind } from '../boleta/alertas';
import { diffDays, formatDay, relativeDay, type Day } from './dates';
import type { GestionState, Tarea } from './types';

/** Days before the cierre by which the boleta must be asked to the bank. */
export const BOLETA_PEDIR_DIAS = 10;
/** A task due in this many days or fewer, and not delivered, is about to expire. */
export const POR_VENCER_DIAS = 3;
/** «Acusó recibo» for more than this many days, with no progress, is a warning. */
export const ACUSO_SIN_AVANCE_DIAS = 2;

export type AlertaKind = AlertaBoletaKind | 'boleta-pedir' | 'vencida' | 'por-vencer' | 'acuso-sin-avance';

export type Alerta = {
  /** Stable, so a list of alerts keeps its identity between renders. */
  id: string;
  kind: AlertaKind;
  tone: 'danger' | 'warning';
  text: string;
  /** The task it is about, to open it. `null` for the boletas. */
  tareaId: string | null;
};

/** Delivered tasks are done: nothing about them is late. Acknowledging receipt is not delivering. */
const abierta = (tarea: Tarea) => tarea.estado !== 'entregada';

/** Whether the boleta was already asked to the bank, or is in hand. */
export function boletaPedida(state: GestionState, today: Day): boolean {
  // An issued boleta whose emisión is still ahead is a plan, not an order to the bank.
  const enCurso = state.boletas.some((boleta) => boleta.tipo === 'seriedad' && boleta.estado !== 'por-pedir' && !(boleta.estado === 'emitida' && boleta.emision !== null && boleta.emision > today));
  if (enCurso) return true;
  const pedir = state.tareas.find((tarea) => tarea.clave === 'boleta-pedir');
  const tener = state.tareas.find((tarea) => tarea.clave === 'boleta-tener');
  return (pedir !== undefined && pedir.estado !== 'pendiente') || tener?.estado === 'entregada';
}

function quien(tarea: Tarea, state: GestionState): string {
  return state.equipo.find((persona) => persona.id === tarea.responsableId)?.nombre ?? tarea.area;
}

const byFecha = (a: Tarea, b: Tarea) => (a.fecha ?? '').localeCompare(b.fecha ?? '');

/** Everything that needs attention, the most serious first. Pure: `today` is given. */
export function calcularAlertas(state: GestionState, today: Day): Alerta[] {
  const alertas: Alerta[] = [];
  const { cierre } = state.fechas;

  // The boletas: validity against what the bases ask, expiry without an extension, and approved extensions without their letter.
  const deBoletas = alertasBoletas(state.boletas, cierre, today).map((alerta): Alerta => ({ id: alerta.id, kind: alerta.kind, tone: alerta.tone, text: alerta.text, tareaId: null }));
  alertas.push(...deBoletas.filter((alerta) => alerta.tone === 'danger'));

  if (cierre !== null) {
    const faltan = diffDays(today, cierre);
    if (faltan >= 0 && faltan <= BOLETA_PEDIR_DIAS && !boletaPedida(state, today)) {
      const tarea = state.tareas.find((candidate) => candidate.clave === 'boleta-pedir');
      const plazo = faltan === 0 ? 'El cierre es hoy' : faltan === 1 ? 'Falta 1 día para el cierre' : `Faltan ${faltan} días para el cierre`;
      alertas.push({
        id: 'boleta-pedir',
        kind: 'boleta-pedir',
        tone: 'danger',
        text: tarea ? `${plazo} y la boleta de garantía sigue sin pedirse al banco.` : `${plazo} y la boleta de garantía no está pedida. Crea la tarea o registra su emisión.`,
        tareaId: tarea?.id ?? null,
      });
    }
  }

  const conFecha = state.tareas.filter((tarea): tarea is Tarea & { fecha: Day } => abierta(tarea) && tarea.fecha !== null);

  for (const tarea of conFecha.filter((candidate) => candidate.fecha < today).sort(byFecha)) {
    alertas.push({
      id: `vencida:${tarea.id}`,
      kind: 'vencida',
      tone: 'danger',
      text: `Vencida ${relativeDay(today, tarea.fecha)} (${formatDay(tarea.fecha)}): ${tarea.titulo}, a cargo de ${quien(tarea, state)}.`,
      tareaId: tarea.id,
    });
  }

  for (const tarea of conFecha.filter((candidate) => candidate.fecha >= today && diffDays(today, candidate.fecha) <= POR_VENCER_DIAS).sort(byFecha)) {
    alertas.push({
      id: `por-vencer:${tarea.id}`,
      kind: 'por-vencer',
      tone: 'warning',
      text: `Vence ${relativeDay(today, tarea.fecha)} (${formatDay(tarea.fecha)}): ${tarea.titulo}, a cargo de ${quien(tarea, state)}.`,
      tareaId: tarea.id,
    });
  }

  for (const tarea of state.tareas.filter((candidate) => candidate.estado === 'acuso' && diffDays(candidate.estadoDesde, today) > ACUSO_SIN_AVANCE_DIAS)) {
    alertas.push({
      id: `acuso:${tarea.id}`,
      kind: 'acuso-sin-avance',
      tone: 'warning',
      text: `${quien(tarea, state)} acusó recibo ${relativeDay(today, tarea.estadoDesde)} y no hay avance: ${tarea.titulo}.`,
      tareaId: tarea.id,
    });
  }

  // The warnings of the boletas go with the other warnings, after what is serious.
  alertas.push(...deBoletas.filter((alerta) => alerta.tone === 'warning'));
  return alertas;
}

/** Open tasks due within the next 7 days, today included. A late task is counted apart. */
export const SEMANA_DIAS = 7;

/** What the short line says with no task and no close date: the empty list says it already. */
export const SIN_TAREAS = 'Sin tareas';

/** The short line of the project head: «2 vencidas · 3 vencen esta semana · boleta en 4 días». */
export function resumenCorto(state: GestionState, today: Day): string {
  const partes: string[] = [];
  const abiertas = state.tareas.filter((tarea): tarea is Tarea & { fecha: Day } => abierta(tarea) && tarea.fecha !== null);
  const vencidas = abiertas.filter((tarea) => tarea.fecha < today).length;
  const semana = abiertas.filter((tarea) => tarea.fecha >= today && diffDays(today, tarea.fecha) <= SEMANA_DIAS).length;
  if (vencidas > 0) partes.push(vencidas === 1 ? '1 vencida' : `${vencidas} vencidas`);
  if (semana > 0) partes.push(semana === 1 ? '1 vence esta semana' : `${semana} vencen esta semana`);

  // The boleta that matters is the earliest of its tasks that is not delivered yet.
  const boleta = abiertas.filter((tarea) => tarea.clave === 'boleta-pedir' || tarea.clave === 'boleta-tener').sort(byFecha)[0];
  if (boleta) {
    const dias = diffDays(today, boleta.fecha);
    partes.push(dias < 0 ? 'boleta atrasada' : dias === 0 ? 'boleta para hoy' : dias === 1 ? 'boleta en 1 día' : `boleta en ${dias} días`);
  }

  if (partes.length > 0) return partes.join(' · ');
  const { cierre } = state.fechas;
  if (state.tareas.length > 0) return abiertas.length === 0 ? 'Todo entregado' : 'Sin plazos cerca';
  if (cierre !== null) {
    const faltan = diffDays(today, cierre);
    if (faltan >= 0) return `Cierre ${relativeDay(today, cierre)}`;
  }
  return SIN_TAREAS;
}
