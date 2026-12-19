import type { Invitee, QuoteItem, QuoteRequest } from './model';

/** Fixed data for the tests of the quotes tab. Not used by the app. */
export const TODAY = '2026-12-18';

export const item = (id: string, description: string, over: Partial<QuoteItem> = {}): QuoteItem => ({
  id,
  description,
  spec: '',
  unit: 'un',
  quantity: 10,
  link: null,
  ...over,
});

export const invitee = (id: string, name: string, status: Invitee['status'], prices: Record<string, number> = {}, over: Partial<Invitee> = {}): Invitee => ({
  id,
  name,
  contact: '',
  status,
  receivedAt: null,
  prices,
  ...over,
});

/**
 * Four items; A priced a, b and c, B priced b and c; nobody priced d. Lowest: a for A, b for B, c for A.
 * The answers deadline is 5 days from `TODAY`.
 */
export function sampleRequest(over: Partial<QuoteRequest> = {}): QuoteRequest {
  return {
    id: 'r-1',
    kind: 'materiales',
    name: 'Cerámica de prueba',
    closingDate: '2027-01-17',
    confirmBy: '2026-12-21',
    responseDeadline: '2026-12-23',
    items: [item('a', 'Cerámica'), item('b', 'Adhesivo'), item('c', 'Fragüe'), item('d', 'Cruceta')],
    invitees: [
      invitee('A', 'Proveedor A', 'cotizo', { a: 100, b: 60, c: 30 }),
      invitee('B', 'Proveedor B', 'cotizo', { b: 50, c: 30.5 }),
      invitee('C', 'Proveedor C', 'sin-respuesta'),
    ],
    ...over,
  };
}
