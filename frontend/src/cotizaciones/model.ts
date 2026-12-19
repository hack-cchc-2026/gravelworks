import type { Day } from './dates';

export type RequestKind = 'materiales' | 'especialidad' | 'maquinaria';

export const KIND_OPTIONS: readonly RequestKind[] = ['materiales', 'especialidad', 'maquinaria'];

export const REQUEST_KIND_LABEL: Record<RequestKind, string> = {
  materiales: 'Materiales',
  especialidad: 'Especialidad',
  maquinaria: 'Maquinaria',
};

/** Who is asked: materials go to procurement, whole specialties to contractors. */
export const INVITEE_NOUN: Record<RequestKind, { singular: string; plural: string }> = {
  materiales: { singular: 'proveedor', plural: 'proveedores' },
  especialidad: { singular: 'contratista', plural: 'contratistas' },
  maquinaria: { singular: 'arrendador', plural: 'arrendadores' },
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

/** How a machine is rented: by the hour, day or month, with or without an operator. */
export type RentalBasis = 'hora' | 'dia' | 'mes';

export const RENTAL_BASIS_OPTIONS: readonly RentalBasis[] = ['hora', 'dia', 'mes'];

export const RENTAL_BASIS_LABEL: Record<RentalBasis, string> = { hora: 'Por hora', dia: 'Por día', mes: 'Por mes' };

/** The unit of the price of a rental: what one price covers. */
export const RENTAL_UNIT: Record<RentalBasis, string> = { hora: 'h', dia: 'día', mes: 'mes' };

const RENTAL_PERIOD_WORD: Record<RentalBasis, { one: string; many: string }> = {
  hora: { one: 'hora', many: 'horas' },
  dia: { one: 'día', many: 'días' },
  mes: { one: 'mes', many: 'meses' },
};

export type RentalTerms = {
  basis: RentalBasis;
  operator: boolean;
  /** How many machines. `null` is not known, never zero. */
  equipment: number | null;
  /** How long they are used, counted in the basis (30 days, 8 months). `null` is not known. */
  period: number | null;
};

const quantityText = new Intl.NumberFormat('es-CL', { maximumFractionDigits: 2 });

/** What is paid for in total: machines times the period. `null` while either is not known. */
export function rentalQuantity(terms: RentalTerms): number | null {
  return terms.equipment !== null && terms.period !== null && terms.equipment > 0 && terms.period > 0 ? terms.equipment * terms.period : null;
}

/** "Por día, con operador": the mode of the rental, which also tells two quotes of the same machine apart. */
export function rentalMode(terms: Pick<RentalTerms, 'basis' | 'operator'>): string {
  return `${RENTAL_BASIS_LABEL[terms.basis]}, ${terms.operator ? 'con operador' : 'sin operador'}`;
}

/** "Por día, con operador. 2 equipos por 120 días". Only the mode while the amounts are not known. */
export function rentalText(terms: RentalTerms): string {
  const word = RENTAL_PERIOD_WORD[terms.basis];
  const equipment = terms.equipment === null ? null : `${quantityText.format(terms.equipment)} ${terms.equipment === 1 ? 'equipo' : 'equipos'}`;
  const period = terms.period === null ? null : `${quantityText.format(terms.period)} ${terms.period === 1 ? word.one : word.many}`;
  const amounts = equipment && period ? `. ${equipment} por ${period}` : '';
  return `${rentalMode(terms)}${amounts}`;
}

export type QuoteItem = {
  id: string;
  description: string;
  /** Brand, model or grade. Empty is "not known yet": it shows as «Falta especificar». */
  spec: string;
  unit: string;
  /** `null` is not known, never zero. */
  quantity: number | null;
  link: ItemLink | null;
  /** Only for machinery: how it is rented. Then `unit` is the unit of the rental and `quantity` its total (machines times period). */
  rental?: RentalTerms;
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
  /** What the supplier or contractor does or sells ("Acero de refuerzo"). Missing is not written. */
  specialty?: string;
  /** Last day the prices hold. Missing is not written: it is never taken as «sin vencimiento». */
  validUntil?: Day | null;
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

export type ItemPatch = Partial<Pick<QuoteItem, 'description' | 'spec' | 'unit' | 'quantity' | 'rental'>>;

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

export type InviteePatch = Partial<Pick<Invitee, 'name' | 'contact' | 'status' | 'receivedAt' | 'notes' | 'specialty' | 'validUntil'>>;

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
