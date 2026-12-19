import { diffDays, formatDay, relativeDay, type Day } from '../gestion/dates';
import type { Boleta } from '../gestion/types';
import { estaCerrada, extensionesPendientes, nombreBoleta, tieneDocumento, vencimientoEfectivo, vigencia } from './model';

/** A boleta that expires in this many days or fewer, with no extension asked, needs attention. */
export const BOLETA_POR_VENCER_DIAS = 15;

export type AlertaBoletaKind = 'boleta-vigencia' | 'boleta-vence' | 'boleta-extension-sin-documento';

export type AlertaBoleta = {
  id: string;
  kind: AlertaBoletaKind;
  tone: 'danger' | 'warning';
  text: string;
  boletaId: string;
};

/**
 * What is wrong with the boletas de garantía. Pure: `today` and the cierre are given. A boleta that was given back
 * says nothing. Three cases:
 * - its expiry (with the approved extensions) falls before the minimum validity the bases ask;
 * - it expires in 15 days or fewer and no extension was asked;
 * - an extension was approved and its letter is not recorded.
 */
export function alertasBoletas(boletas: readonly Boleta[], cierre: Day | null, today: Day): AlertaBoleta[] {
  const alertas: AlertaBoleta[] = [];
  for (const boleta of boletas) {
    if (estaCerrada(boleta)) continue;
    const nombre = nombreBoleta(boleta);
    const pendientes = extensionesPendientes(boleta);

    const check = vigencia(boleta, cierre);
    if (check && !check.cumple) {
      const dias = -check.holgura;
      const corrige = pendientes.find((item) => item.nuevoVencimiento !== null && item.nuevoVencimiento >= check.minima);
      alertas.push({
        id: `boleta-vigencia:${boleta.id}`,
        kind: 'boleta-vigencia',
        tone: corrige ? 'warning' : 'danger',
        text: corrige
          ? `${nombre} vence el ${formatDay(check.vence)}, ${dias === 1 ? '1 día' : `${dias} días`} antes de la vigencia mínima (${formatDay(check.minima)}). La extensión pedida el ${formatDay(corrige.solicitud) || 'sin fecha'} lo corrige cuando el banco la apruebe.`
          : `${nombre} vence el ${formatDay(check.vence)}, ${dias === 1 ? '1 día' : `${dias} días`} antes de la vigencia mínima que piden las bases (${formatDay(check.minima)}). Pide una extensión al banco o corrige las fechas.`,
        boletaId: boleta.id,
      });
    }

    const vence = vencimientoEfectivo(boleta);
    const enMano = boleta.estado === 'emitida' || boleta.estado === 'entregada';
    if (enMano && vence !== null && diffDays(today, vence) <= BOLETA_POR_VENCER_DIAS && pendientes.length === 0) {
      const vencida = vence < today;
      alertas.push({
        id: `boleta-vence:${boleta.id}`,
        kind: 'boleta-vence',
        tone: vencida ? 'danger' : 'warning',
        text: `${nombre} ${vencida ? 'venció' : 'vence'} ${relativeDay(today, vence)} (${formatDay(vence)}) y no hay una extensión pedida.`,
        boletaId: boleta.id,
      });
    }

    for (const extension of boleta.extensiones) {
      if (extension.estado === 'aprobada' && !tieneDocumento(boleta, extension.id)) {
        alertas.push({
          id: `boleta-extension-sin-documento:${extension.id}`,
          kind: 'boleta-extension-sin-documento',
          tone: 'warning',
          text: `La extensión aprobada de ${nombre} no tiene su carta registrada. Anota el documento de respaldo.`,
          boletaId: boleta.id,
        });
      }
    }
  }
  return alertas;
}
