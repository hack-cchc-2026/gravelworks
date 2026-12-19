import { isDay, type Day } from '../days';
import { asArray, isRecord, savedSource } from './source';

/** Cotizaciones (PR #62, key `gw:cotizaciones:<projectId>`): what was asked to suppliers and contractors, and who answered. */
export type CotizacionesInvitee = {
  status: string;
  confirmBy: Day | null;
  /** Items of the request this invitee put a price on. An item without an entry has no price from them. */
  pricedItemIds: string[];
};

export type CotizacionesRequest = { itemIds: string[]; invitees: CotizacionesInvitee[] };

export type CotizacionesData = { requests: CotizacionesRequest[] };

function readRequest(value: unknown): CotizacionesRequest | null {
  if (!isRecord(value)) return null;
  const confirmBy = isDay(value.confirmBy) ? value.confirmBy : null;
  const itemIds = asArray(value.items).flatMap((item) => (isRecord(item) && typeof item.id === 'string' ? [item.id] : []));
  const invitees = asArray(value.invitees).flatMap((invitee): CotizacionesInvitee[] => {
    if (!isRecord(invitee)) return [];
    const prices = isRecord(invitee.prices) ? invitee.prices : {};
    const pricedItemIds = Object.entries(prices).flatMap(([id, price]) => (typeof price === 'number' && Number.isFinite(price) && price > 0 ? [id] : []));
    return [{ status: typeof invitee.status === 'string' ? invitee.status : 'invitado', confirmBy, pricedItemIds }];
  });
  return { itemIds, invitees };
}

export const cotizacionesSource = savedSource<CotizacionesData>('cotizaciones', 'gw:cotizaciones', (data) => {
  if (!isRecord(data) || !Array.isArray(data.requests)) return null;
  return { requests: data.requests.map(readRequest).filter((request): request is CotizacionesRequest => request !== null) };
});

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
