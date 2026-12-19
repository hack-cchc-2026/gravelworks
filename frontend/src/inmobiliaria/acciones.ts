import type { Day } from '../gestion/dates';
import type { Cadena, EstadoPago, EtapaId, Hito, Multa, OrdenCambio, OrdenEstado, PagoEstado, Reclamo, Supuestos, Unidad, UnidadEstado } from './types';

/** Pure changes of a chain: each one gives a new chain and leaves the old one as it was. */

const RECEPCION = /recepción municipal definitiva/i;

const replace = <T extends { id: string }>(items: readonly T[], id: string, change: (item: T) => T): T[] => items.map((item) => (item.id === id ? change(item) : item));
const without = <T extends { id: string }>(items: readonly T[], id: string): T[] => items.filter((item) => item.id !== id);

/** Marks a milestone as met on `day`. The recepción municipal definitiva also starts the legal guarantees. */
export function cumplirHito(cadena: Cadena, id: string, day: Day): Cadena {
  const hito = cadena.hitos.find((item) => item.id === id);
  if (!hito) return cadena;
  return {
    ...cadena,
    hitos: replace(cadena.hitos, id, (item) => ({ ...item, estado: 'cumplido', real: day })),
    recepcionDefinitiva: RECEPCION.test(hito.titulo) ? day : cadena.recepcionDefinitiva,
  };
}

/** Opens a met milestone again. */
export function reabrirHito(cadena: Cadena, id: string): Cadena {
  const hito = cadena.hitos.find((item) => item.id === id);
  if (!hito) return cadena;
  return {
    ...cadena,
    hitos: replace(cadena.hitos, id, (item) => ({ ...item, estado: 'en-curso', real: null })),
    recepcionDefinitiva: RECEPCION.test(hito.titulo) ? null : cadena.recepcionDefinitiva,
  };
}

/** Changes the fields of a milestone. A met one keeps its day; an open one never has a real day. */
export function editarHito(cadena: Cadena, id: string, patch: Partial<Pick<Hito, 'titulo' | 'responsable' | 'plan' | 'documentos'>>): Cadena {
  return { ...cadena, hitos: replace(cadena.hitos, id, (item) => ({ ...item, ...patch })) };
}

export function agregarHito(cadena: Cadena, hito: Hito): Cadena {
  return { ...cadena, hitos: [...cadena.hitos, hito] };
}

export const quitarHito = (cadena: Cadena, id: string): Cadena => ({ ...cadena, hitos: without(cadena.hitos, id) });

export function editarCosto(cadena: Cadena, etapa: EtapaId, presupuestado: number | null, real: number): Cadena {
  return { ...cadena, costos: { ...cadena.costos, [etapa]: { presupuestado, real } } };
}

export const editarSupuestos = (cadena: Cadena, patch: Partial<Supuestos>): Cadena => ({ ...cadena, supuestos: { ...cadena.supuestos, ...patch } });

export const fijarRecepcion = (cadena: Cadena, day: Day | null): Cadena => ({ ...cadena, recepcionDefinitiva: day });

// ------------------------------------------------------------ estados de pago

/** The next number of a list of numbered things. */
export const siguienteNumero = (items: readonly { numero: number }[]): number => Math.max(0, ...items.map((item) => item.numero)) + 1;

export const agregarPago = (cadena: Cadena, pago: EstadoPago): Cadena => ({ ...cadena, pagos: [...cadena.pagos, pago] });

/** Changes the state of an estado de pago. «Pagado» needs the day of the payment; any other state clears it. */
export function cambiarEstadoPago(cadena: Cadena, id: string, estado: PagoEstado, day: Day): Cadena {
  return { ...cadena, pagos: replace(cadena.pagos, id, (pago) => ({ ...pago, estado, pagadoEl: estado === 'pagado' ? day : null })) };
}

export const quitarPago = (cadena: Cadena, id: string): Cadena => ({ ...cadena, pagos: without(cadena.pagos, id) });

export const agregarOrden = (cadena: Cadena, orden: OrdenCambio): Cadena => ({ ...cadena, ordenes: [...cadena.ordenes, orden] });

export const cambiarEstadoOrden = (cadena: Cadena, id: string, estado: OrdenEstado): Cadena => ({ ...cadena, ordenes: replace(cadena.ordenes, id, (orden) => ({ ...orden, estado })) });

export const quitarOrden = (cadena: Cadena, id: string): Cadena => ({ ...cadena, ordenes: without(cadena.ordenes, id) });

export const agregarMulta = (cadena: Cadena, multa: Multa): Cadena => ({ ...cadena, multas: [...cadena.multas, multa] });

export const quitarMulta = (cadena: Cadena, id: string): Cadena => ({ ...cadena, multas: without(cadena.multas, id) });

// ------------------------------------------------------------ sales

export const agregarUnidad = (cadena: Cadena, unidad: Unidad): Cadena => ({ ...cadena, unidades: [...cadena.unidades, unidad] });

export const quitarUnidad = (cadena: Cadena, id: string): Cadena => ({
  ...cadena,
  unidades: without(cadena.unidades, id),
  // A complaint about a unit that no longer exists stays, as a complaint of the whole building.
  reclamos: cadena.reclamos.map((reclamo) => (reclamo.unidadId === id ? { ...reclamo, unidadId: null } : reclamo)),
});

/**
 * Moves a unit along its sale. A promesa without a day takes today; going back to «disponible» clears every day of the sale,
 * so the cash flow never counts income of a unit that is no longer sold.
 */
export function cambiarEstadoUnidad(cadena: Cadena, id: string, estado: UnidadEstado, day: Day): Cadena {
  return {
    ...cadena,
    unidades: replace(cadena.unidades, id, (unidad) => {
      if (estado === 'disponible') return { ...unidad, estado, fechaPromesa: null, fechaEscritura: null, fechaInscripcion: null, fechaEntrega: null };
      const fechaPromesa = unidad.fechaPromesa ?? day;
      // The day of the escritura is real once the unit is escriturada: a day still ahead was only a plan.
      const fechaEscritura = unidad.fechaEscritura && unidad.fechaEscritura <= day ? unidad.fechaEscritura : day;
      if (estado === 'promesada') return { ...unidad, estado, fechaPromesa, fechaInscripcion: null, fechaEntrega: null };
      if (estado === 'escriturada') return { ...unidad, estado, fechaPromesa, fechaEscritura, fechaEntrega: null };
      return { ...unidad, estado, fechaPromesa, fechaEscritura, fechaInscripcion: unidad.fechaInscripcion ?? day, fechaEntrega: day };
    }),
  };
}

export const editarUnidad = (cadena: Cadena, id: string, patch: Partial<Pick<Unidad, 'fechaEscritura' | 'fechaInscripcion' | 'credito'>>): Cadena => ({
  ...cadena,
  unidades: replace(cadena.unidades, id, (unidad) => ({ ...unidad, ...patch })),
});

// ------------------------------------------------------------ after-sale

export const agregarReclamo = (cadena: Cadena, reclamo: Reclamo): Cadena => ({ ...cadena, reclamos: [...cadena.reclamos, reclamo] });

export const cerrarReclamo = (cadena: Cadena, id: string, day: Day): Cadena => ({ ...cadena, reclamos: replace(cadena.reclamos, id, (reclamo) => ({ ...reclamo, cierre: day })) });

export const reabrirReclamo = (cadena: Cadena, id: string): Cadena => ({ ...cadena, reclamos: replace(cadena.reclamos, id, (reclamo) => ({ ...reclamo, cierre: null })) });

export const quitarReclamo = (cadena: Cadena, id: string): Cadena => ({ ...cadena, reclamos: without(cadena.reclamos, id) });
