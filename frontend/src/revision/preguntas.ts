import { answersByQuery } from '../pendientes/aclaraciones/answers';
import type { Aclaracion } from '../pendientes/aclaraciones/store';
import { buildList } from '../pendientes/list';
import type { PendientesState } from '../pendientes/store';
import type { RevisionState } from './store';
import type { Supuesto } from './types';

/** `abierto` nobody asked yet; `preguntado` it is a consulta of Pendientes waiting; `resuelto` answered or already known; `descartado` set aside. */
export type EstadoSupuesto = 'abierto' | 'preguntado' | 'resuelto' | 'descartado';

export type SupuestoConEstado = { supuesto: Supuesto; estado: EstadoSupuesto; consultaId: string | null };

export type CuentaSupuestos = {
  /** Open ones, asked or not: what is left to reduce before the close. */
  abiertos: number;
  /** Of the open ones, the ones that are already a consulta in Pendientes. */
  preguntados: number;
  /** Answered in Pendientes, or already known by the person. */
  resueltos: number;
};

export type Supuestos = { items: SupuestoConEstado[]; cuenta: CuentaSupuestos };

/** The ids of the consultas of Pendientes that were closed: answered by an aclaración, or marked as resolved. */
export function consultasCerradas(pendientes: PendientesState, aclaraciones: readonly Aclaracion[]): Set<string> {
  const { resolved } = buildList([], pendientes, answersByQuery(aclaraciones));
  return new Set(resolved.map((consulta) => consulta.id));
}

/**
 * Where each assumption stands. An assumption whose consulta was answered, or that the person already knew, is resolved
 * and leaves the open list; one whose consulta was deleted from Pendientes is open again. Resolved wins over discarded,
 * and discarded ones count nowhere. Every number is of different assumptions: none is counted twice.
 */
export function clasificarSupuestos(
  supuestos: readonly Supuesto[],
  revision: Pick<RevisionState, 'descartados' | 'preguntados' | 'resueltos'>,
  pendientes: PendientesState,
  aclaraciones: readonly Aclaracion[],
): Supuestos {
  const existentes = new Set(pendientes.custom.map((consulta) => consulta.id));
  const cerradas = consultasCerradas(pendientes, aclaraciones);
  const items = supuestos.map((supuesto): SupuestoConEstado => {
    const consultaId = revision.preguntados[supuesto.id];
    const vigente = consultaId !== undefined && existentes.has(consultaId) ? consultaId : null;
    let estado: EstadoSupuesto = 'abierto';
    if (revision.resueltos.includes(supuesto.id) || (vigente !== null && cerradas.has(vigente))) estado = 'resuelto';
    else if (revision.descartados.includes(supuesto.id)) estado = 'descartado';
    else if (vigente !== null) estado = 'preguntado';
    return { supuesto, estado, consultaId: vigente };
  });
  // A resolved assumption that the rules no longer find (its data was filled in) still counts as resolved.
  const vistos = new Set(supuestos.map((supuesto) => supuesto.id));
  const aparte = new Set<string>(revision.resueltos.filter((id) => !vistos.has(id)));
  for (const [id, consultaId] of Object.entries(revision.preguntados)) {
    if (!vistos.has(id) && existentes.has(consultaId) && cerradas.has(consultaId)) aparte.add(id);
  }
  const cuenta: CuentaSupuestos = {
    abiertos: items.filter((item) => item.estado === 'abierto' || item.estado === 'preguntado').length,
    preguntados: items.filter((item) => item.estado === 'preguntado').length,
    resueltos: items.filter((item) => item.estado === 'resuelto').length + aparte.size,
  };
  return { items, cuenta };
}
