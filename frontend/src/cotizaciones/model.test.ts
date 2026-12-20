// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { addInvitee, addItems, addRequest, removeInvitee, removeItem, removeRequest, setPrice, updateInvitee, updateItem, updateRequest } from './model';
import { invitee, item, sampleRequest, TODAY } from './testData';

const state = () => ({ requests: [sampleRequest()] });
const request = (s: ReturnType<typeof state>) => s.requests[0];
const guest = (s: ReturnType<typeof state>, id: string) => request(s).invitees.find((each) => each.id === id)!;

describe('requests', () => {
  it('adds, edits and removes a request', () => {
    const added = addRequest(state(), sampleRequest({ id: 'r-2', name: 'Otra' }));
    expect(added.requests.map((each) => each.id)).toEqual(['r-1', 'r-2']);
    expect(updateRequest(added, 'r-2', { name: 'Nueva' }).requests[1].name).toBe('Nueva');
    expect(removeRequest(added, 'r-1').requests.map((each) => each.id)).toEqual(['r-2']);
  });

  it('ignores a change to a request that does not exist', () => {
    const before = state();
    expect(updateRequest(before, 'nope', { name: 'x' })).toBe(before);
  });
});

describe('items', () => {
  it('adds and edits items', () => {
    const added = addItems(state(), 'r-1', [item('e', 'Nuevo')]);
    expect(request(added).items.at(-1)?.id).toBe('e');
    expect(request(updateItem(added, 'r-1', 'e', { spec: 'Grado 2', quantity: null })).items.at(-1)).toMatchObject({ spec: 'Grado 2', quantity: null });
  });

  it('removing an item also removes the prices written for it', () => {
    const next = removeItem(state(), 'r-1', 'b');
    expect(request(next).items.map((each) => each.id)).toEqual(['a', 'c', 'd']);
    expect(guest(next, 'A').prices).toEqual({ a: 100, c: 30 });
    expect(guest(next, 'B').prices).toEqual({ c: 30.5 });
  });
});

describe('invitees', () => {
  it('adds, edits and removes an invitee', () => {
    const added = addInvitee(state(), 'r-1', invitee('D', 'Proveedor D', 'invitado'));
    expect(request(added).invitees).toHaveLength(4);
    expect(guest(updateInvitee(added, 'r-1', 'D', { status: 'confirmo' }), 'D').status).toBe('confirmo');
    expect(request(removeInvitee(added, 'r-1', 'D')).invitees).toHaveLength(3);
  });
});

describe('setPrice', () => {
  it('writes a price, moves the invitee to «Cotizó» and records the day it arrived', () => {
    const next = setPrice(state(), 'r-1', 'C', 'a', 120, TODAY);
    expect(guest(next, 'C')).toMatchObject({ prices: { a: 120 }, status: 'cotizo', receivedAt: TODAY });
  });

  it('keeps the day already written', () => {
    const before = updateInvitee(state(), 'r-1', 'A', { receivedAt: '2026-12-10' });
    expect(guest(setPrice(before, 'r-1', 'A', 'd', 5, TODAY), 'A').receivedAt).toBe('2026-12-10');
  });

  it('removes the price with null: it goes back to no price, not to zero', () => {
    const next = setPrice(state(), 'r-1', 'A', 'a', null, TODAY);
    expect('a' in guest(next, 'A').prices).toBe(false);
  });

  it('ignores zero, negative and not-a-number', () => {
    const before = state();
    expect(setPrice(before, 'r-1', 'A', 'a', 0, TODAY)).toBe(before);
    expect(setPrice(before, 'r-1', 'A', 'a', -3, TODAY)).toBe(before);
    expect(setPrice(before, 'r-1', 'A', 'a', Number.NaN, TODAY)).toBe(before);
  });

  it('takes no price from an invitee that declined', () => {
    const declined = updateInvitee(state(), 'r-1', 'C', { status: 'declino' });
    expect(guest(setPrice(declined, 'r-1', 'C', 'a', 10, TODAY), 'C').prices).toEqual({});
  });
});
