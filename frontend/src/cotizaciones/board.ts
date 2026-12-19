import { daysBetween, type Day } from './dates';
import { URGENT_DAYS } from './deadlines';
import type { Invitee, QuoteItem, QuoteRequest } from './model';

/** The invitees that can still send prices: everyone but those who declined. */
const canPrice = (invitee: Invitee) => invitee.status !== 'declino';

/** The price an invitee gave for an item, or `null` when there is none. Never zero. */
export function priceOf(invitee: Invitee, itemId: string): number | null {
  if (!canPrice(invitee)) return null;
  const value = invitee.prices[itemId];
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null;
}

export type Board = {
  totalItems: number;
  /** Items with a price from at least one invitee. */
  pricedItems: number;
  /** Items that no invitee has priced, in the order of the request. */
  missing: QuoteItem[];
  /** Invitees that have not answered: still «Invitado» or marked «Sin respuesta». */
  unanswered: Invitee[];
  /** Invitees that confirmed and have not sent prices yet. */
  awaiting: Invitee[];
  declined: Invitee[];
  /** Days from today to the answers deadline. Negative once it has passed. */
  daysLeft: number;
  /** There are invitees and none of them can quote: all declined or did not answer. */
  nobodyCanQuote: boolean;
  /** `URGENT_DAYS` days or fewer (or already overdue) and items still without price. */
  urgent: boolean;
};

export function summarizeRequest(request: QuoteRequest, today: Day): Board {
  const missing = request.items.filter((item) => !request.invitees.some((invitee) => priceOf(invitee, item.id) !== null));
  const daysLeft = daysBetween(today, request.responseDeadline);
  const nobodyCanQuote =
    request.invitees.length > 0 && request.invitees.every((invitee) => invitee.status === 'declino' || invitee.status === 'sin-respuesta');
  return {
    totalItems: request.items.length,
    pricedItems: request.items.length - missing.length,
    missing,
    unanswered: request.invitees.filter((invitee) => invitee.status === 'invitado' || invitee.status === 'sin-respuesta'),
    awaiting: request.invitees.filter((invitee) => invitee.status === 'confirmo'),
    declined: request.invitees.filter((invitee) => invitee.status === 'declino'),
    daysLeft,
    nobodyCanQuote,
    urgent: missing.length > 0 && daysLeft <= URGENT_DAYS,
  };
}

/** "98 de 100 con precio". */
export function progressText(board: Pick<Board, 'totalItems' | 'pricedItems'>): string {
  if (board.totalItems === 0) return 'Sin ítems';
  return `${board.pricedItems} de ${board.totalItems} con precio`;
}

/** "Quedan 5 días", "Queda 1 día", "Vence hoy", "Venció hace 2 días". */
export function daysLeftText(daysLeft: number): string {
  if (daysLeft === 0) return 'Vence hoy';
  if (daysLeft === 1) return 'Queda 1 día';
  if (daysLeft > 1) return `Quedan ${daysLeft} días`;
  return daysLeft === -1 ? 'Venció ayer' : `Venció hace ${-daysLeft} días`;
}

/** The warning of a request with few days left and items still without price. */
export function urgentText(board: Pick<Board, 'daysLeft' | 'missing'>): string {
  const missing = board.missing.length === 1 ? '1 ítem sin precio' : `${board.missing.length} ítems sin precio`;
  const when =
    board.daysLeft < 0
      ? 'El plazo de respuesta ya venció'
      : board.daysLeft === 0
        ? 'El plazo de respuesta vence hoy'
        : `${daysLeftText(board.daysLeft)} para el plazo de respuesta`;
  return `${when} y faltan ${missing}.`;
}

export type ComparisonCell = {
  invitee: Invitee;
  /** `null` is «Sin precio». */
  price: number | null;
  /** The lowest price of the row. Several invitees can share it. */
  lowest: boolean;
};

export type ComparisonRow = { item: QuoteItem; cells: ComparisonCell[] };

export type Comparison = {
  /** Invitees that did not decline, in the order of the request. */
  columns: Invitee[];
  rows: ComparisonRow[];
  /** Invitees that declined, listed apart so they do not fill the table with empty cells. */
  declined: Invitee[];
};

/** Rows are items and columns invitees. The lowest price of each row is marked; a cell without price stays without price. */
export function buildComparison(request: QuoteRequest): Comparison {
  const columns = request.invitees.filter(canPrice);
  const rows = request.items.map((item): ComparisonRow => {
    const prices = columns.map((invitee) => priceOf(invitee, item.id));
    const known = prices.filter((price): price is number => price !== null);
    const min = known.length > 0 ? Math.min(...known) : null;
    return {
      item,
      cells: columns.map((invitee, index) => ({ invitee, price: prices[index], lowest: min !== null && prices[index] === min })),
    };
  });
  return { columns, rows, declined: request.invitees.filter((invitee) => !canPrice(invitee)) };
}

/** How many items an invitee priced, to show next to its name instead of a total that would hide the gaps. */
export function pricedBy(invitee: Invitee, items: readonly QuoteItem[]): number {
  return items.filter((item) => priceOf(invitee, item.id) !== null).length;
}
