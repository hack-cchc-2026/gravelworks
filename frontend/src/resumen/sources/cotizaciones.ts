import { priceOf } from '../../cotizaciones/board';
import type { CotizacionesState } from '../../cotizaciones/model';
import { getCotizacionesStore } from '../../cotizaciones/store';
import type { Day } from '../days';
import type { ResumenSource } from './source';

/** Cotizaciones (`gw:cotizaciones:<projectId>`): what was asked to suppliers and contractors, and who answered. It is in `dev`, so it is read with its own store. */
export type CotizacionesInvitee = {
  status: string;
  confirmBy: Day | null;
  /** Items of the request this invitee put a price on. An item without an entry has no price from them. */
  pricedItemIds: string[];
};

export type CotizacionesRequest = { itemIds: string[]; invitees: CotizacionesInvitee[] };

export type CotizacionesData = { requests: CotizacionesRequest[] };

/** What the Resumen needs of a request: the items, and for each invitee its answer and the items it priced. */
export function summarizeCotizaciones(state: CotizacionesState): CotizacionesData | null {
  if (state.requests.length === 0) return null;
  return {
    requests: state.requests.map((request) => ({
      itemIds: request.items.map((item) => item.id),
      invitees: request.invitees.map((invitee) => ({
        status: invitee.status,
        confirmBy: request.confirmBy,
        pricedItemIds: request.items.filter((item) => priceOf(invitee, item.id) !== null).map((item) => item.id),
      })),
    })),
  };
}

export const cotizacionesSource: ResumenSource<CotizacionesData> = {
  id: 'cotizaciones',
  read: (projectId) => summarizeCotizaciones(getCotizacionesStore().get(projectId)),
};

/** Items asked for, and how many have a price from at least one invitee. */
export function itemsPriced(data: CotizacionesData): { items: number; priced: number } {
  let items = 0;
  let priced = 0;
  for (const request of data.requests) {
    items += request.itemIds.length;
    priced += request.itemIds.filter((id) => request.invitees.some((invitee) => invitee.pricedItemIds.includes(id))).length;
  }
  return { items, priced };
}

/** Invitees that did not answer: they said so, or they were invited and the day to confirm already passed. */
export function inviteesSinRespuesta(data: CotizacionesData, today: Day): number {
  let count = 0;
  for (const request of data.requests) {
    for (const invitee of request.invitees) {
      const late = invitee.status === 'invitado' && invitee.confirmBy !== null && invitee.confirmBy < today;
      if (invitee.status === 'sin-respuesta' || late) count += 1;
    }
  }
  return count;
}
