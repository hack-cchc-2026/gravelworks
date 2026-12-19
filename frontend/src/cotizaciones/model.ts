import type { Day } from './dates';

export type RequestKind = 'materiales' | 'especialidad';

export const KIND_OPTIONS: readonly RequestKind[] = ['materiales', 'especialidad'];

export const REQUEST_KIND_LABEL: Record<RequestKind, string> = {
  materiales: 'Materiales',
  especialidad: 'Especialidad',
};

/** Who is asked: materials go to procurement, whole specialties to contractors. */
export const INVITEE_NOUN: Record<RequestKind, { singular: string; plural: string }> = {
  materiales: { singular: 'proveedor', plural: 'proveedores' },
  especialidad: { singular: 'contratista', plural: 'contratistas' },
};

export type InviteeStatus = 'invitado' | 'confirmo' | 'declino' | 'cotizo' | 'sin-respuesta';

export const STATUS_OPTIONS: readonly InviteeStatus[] = ['invitado', 'confirmo', 'declino', 'cotizo', 'sin-respuesta'];

export const STATUS_LABEL: Record<InviteeStatus, string> = {
  invitado: 'Invitado',
  confirmo: 'Confirmó',
  declino: 'Declinó',
  cotizo: 'Cotizó',
  'sin-respuesta': 'Sin respuesta',
};

/** What an item shows while nobody wrote its brand, model or grade. */
export const UNSPECIFIED = 'Falta especificar';

/** The quantity of the project an item came from, so its price can go back to the itemizado. */
export type ItemLink = {
  conditionId: string;
  qkey: string;
  /** Name of the partida, kept for showing. */
  partida: string;
  /** Label of its type ("Lineal", "Área", "Conteo"). */
  kind: string;
};

export type QuoteItem = {
  id: string;
  description: string;
  /** Brand, model or grade. Empty is "not known yet": it shows as «Falta especificar». */
  spec: string;
  unit: string;
  /** `null` is not known, never zero. */
  quantity: number | null;
  link: ItemLink | null;
};

export type Invitee = {
  id: string;
  name: string;
  contact: string;
  status: InviteeStatus;
  /** Day the prices arrived, or `null`. */
  receivedAt: Day | null;
  /** Unit price by item id. An item without an entry has no price from this invitee: it is not zero. */
  prices: Readonly<Record<string, number>>;
  /** Free text from the quote of this invitee: its conditions (validity, exchange rate, IVA, what it does not include). Missing is the same as empty. */
  notes?: string;
};

export type QuoteRequest = {
  id: string;
  kind: RequestKind;
  name: string;
  /** Close of the tender. */
  closingDate: Day;
  /** Last day for the invitees to confirm they take part. */
  confirmBy: Day;
  /** Last day for the invitees to send their prices. */
  responseDeadline: Day;
  items: QuoteItem[];
  invitees: Invitee[];
};

export type CotizacionesState = { requests: QuoteRequest[] };

export const EMPTY_STATE: CotizacionesState = { requests: [] };

let counter = 0;
export function newId(prefix: string): string {
  counter += 1;
  return `${prefix}-${Date.now().toString(36)}${counter.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

/** A price is a number above zero: zero is how a missing price would look, so it is not accepted. */
export const isValidPrice = (value: number): boolean => Number.isFinite(value) && value > 0;

// --- Pure changes. Each returns a new state; one that does not apply returns the same one. ---

function mapRequest(state: CotizacionesState, requestId: string, change: (request: QuoteRequest) => QuoteRequest): CotizacionesState {
  if (!state.requests.some((request) => request.id === requestId)) return state;
  return { requests: state.requests.map((request) => (request.id === requestId ? change(request) : request)) };
}

export function addRequest(state: CotizacionesState, request: QuoteRequest): CotizacionesState {
  return { requests: [...state.requests, request] };
}

export type RequestPatch = Partial<Pick<QuoteRequest, 'kind' | 'name' | 'closingDate' | 'confirmBy' | 'responseDeadline'>>;

export function updateRequest(state: CotizacionesState, requestId: string, patch: RequestPatch): CotizacionesState {
  return mapRequest(state, requestId, (request) => ({ ...request, ...patch }));
}

export function removeRequest(state: CotizacionesState, requestId: string): CotizacionesState {
  return { requests: state.requests.filter((request) => request.id !== requestId) };
}

export function addItems(state: CotizacionesState, requestId: string, items: QuoteItem[]): CotizacionesState {
  return mapRequest(state, requestId, (request) => ({ ...request, items: [...request.items, ...items] }));
}

export type ItemPatch = Partial<Pick<QuoteItem, 'description' | 'spec' | 'unit' | 'quantity'>>;

export function updateItem(state: CotizacionesState, requestId: string, itemId: string, patch: ItemPatch): CotizacionesState {
  return mapRequest(state, requestId, (request) => ({
    ...request,
    items: request.items.map((item) => (item.id === itemId ? { ...item, ...patch } : item)),
  }));
}

/** Removes the item and the prices that were written for it. */
export function removeItem(state: CotizacionesState, requestId: string, itemId: string): CotizacionesState {
  return mapRequest(state, requestId, (request) => ({
    ...request,
    items: request.items.filter((item) => item.id !== itemId),
    invitees: request.invitees.map((invitee) => {
      if (!(itemId in invitee.prices)) return invitee;
      const prices = { ...invitee.prices };
      delete prices[itemId];
      return { ...invitee, prices };
    }),
  }));
}

export function addInvitee(state: CotizacionesState, requestId: string, invitee: Invitee): CotizacionesState {
  return mapRequest(state, requestId, (request) => ({ ...request, invitees: [...request.invitees, invitee] }));
}

export type InviteePatch = Partial<Pick<Invitee, 'name' | 'contact' | 'status' | 'receivedAt' | 'notes'>>;

export function updateInvitee(state: CotizacionesState, requestId: string, inviteeId: string, patch: InviteePatch): CotizacionesState {
  return mapRequest(state, requestId, (request) => ({
    ...request,
    invitees: request.invitees.map((invitee) => (invitee.id === inviteeId ? { ...invitee, ...patch } : invitee)),
  }));
}

export function removeInvitee(state: CotizacionesState, requestId: string, inviteeId: string): CotizacionesState {
  return mapRequest(state, requestId, (request) => ({ ...request, invitees: request.invitees.filter((invitee) => invitee.id !== inviteeId) }));
}

/**
 * Writes (or, with `null`, removes) the unit price an invitee gave for an item. A value that is not a price is ignored.
 * The first price of an invitee that was still waiting moves it to «Cotizó» and, without a date, writes `today` as the day
 * it was received. An invitee that declined takes no price.
 */
export function setPrice(
  state: CotizacionesState,
  requestId: string,
  inviteeId: string,
  itemId: string,
  value: number | null,
  today: Day,
): CotizacionesState {
  if (value !== null && !isValidPrice(value)) return state;
  return mapRequest(state, requestId, (request) => ({
    ...request,
    invitees: request.invitees.map((invitee) => {
      if (invitee.id !== inviteeId || invitee.status === 'declino') return invitee;
      const prices = { ...invitee.prices };
      if (value === null) {
        delete prices[itemId];
        return { ...invitee, prices };
      }
      return { ...invitee, prices: { ...prices, [itemId]: value }, status: 'cotizo', receivedAt: invitee.receivedAt ?? today };
    }),
  }));
}
