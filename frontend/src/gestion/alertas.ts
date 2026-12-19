import { addDays, diffDays, formatDay, relativeDay, type Day } from './dates';
import type { Fechas, GestionState, Tarea } from './types';

/** Days before the cierre by which the boleta must be asked to the bank. */
export const BOLETA_PEDIR_DIAS = 10;
/** A task due in this many days or fewer, and not delivered, is about to expire. */
export const POR_VENCER_DIAS = 3;
/** «Acusó recibo» for more than this many days, with no progress, is a warning. */
export const ACUSO_SIN_AVANCE_DIAS = 2;

export type AlertaKind = 'boleta-vigencia' | 'boleta-pedir' | 'vencida' | 'por-vencer' | 'acuso-sin-avance';

export type Alerta = {
  /** Stable, so a list of alerts keeps its identity between renders. */
  id: string;
  kind: AlertaKind;
  tone: 'danger' | 'warning';
  text: string;
  /** The task it is about, to open it. `null` for the boleta of the dates. */
  tareaId: string | null;
};

/** Delivered tasks are done: nothing about them is late. Acknowledging receipt is not delivering. */
const abierta = (tarea: Tarea) => tarea.estado !== 'entregada';

/** What a boleta issued on its date leaves of validity after the cierre. */
export type VigenciaBoleta = {
  /** Last day the boleta is valid: its emisión plus its duration. */
  vence: Day;
  /** Days it stays valid after the cierre; negative if it expires before. */
  despuesDelCierre: number;
  exigida: number;
  cumple: boolean;
};

/**
 * The rule: the bases ask the boleta to be valid for `vigenciaExigida` days after the cierre. The boleta is
 * valid until its emisión plus its `duracion`. It fits when that date is at least `vigenciaExigida` days after
 * the cierre. Without all four data (cierre, exigida, emisión, duración) it cannot be known: `null`.
 */
export function vigenciaBoleta(fechas: Fechas): VigenciaBoleta | null {
  const { cierre, boleta } = fechas;
  if (cierre === null || boleta.emision === null || boleta.vigenciaExigida === null || boleta.duracion === null) return null;
  const vence = addDays(boleta.emision, boleta.duracion);
  const despuesDelCierre = diffDays(cierre, vence);
  return { vence, despuesDelCierre, exigida: boleta.vigenciaExigida, cumple: despuesDelCierre >= boleta.vigenciaExigida };
}

/** Whether the boleta was already asked to the bank, or is in hand. */
export function boletaPedida(state: GestionState, today: Day): boolean {
  const { emision } = state.fechas.boleta;
  if (emision !== null && emision <= today) return true;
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

  const vigencia = vigenciaBoleta(state.fechas);
  if (vigencia && !vigencia.cumple) {
    const { emision } = state.fechas.boleta;
    const resto = vigencia.despuesDelCierre >= 0 ? `${vigencia.despuesDelCierre} días después del cierre` : 'antes del cierre';
    alertas.push({
      id: 'boleta-vigencia',
      kind: 'boleta-vigencia',
      tone: 'danger',
      text: `La boleta emitida el ${formatDay(emision)} vence el ${formatDay(vigencia.vence)}, ${resto}, y las bases piden ${vigencia.exigida} días. Cambia la fecha de emisión o su duración.`,
      tareaId: null,
    });
  }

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

  return alertas;
}

/** Open tasks due within the next 7 days, today included. A late task is counted apart. */
export const SEMANA_DIAS = 7;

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
  return 'Sin tareas';
}
