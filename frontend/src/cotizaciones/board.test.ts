// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { buildComparison, daysLeftText, pricedBy, priceOf, progressText, summarizeRequest, urgentText } from './board';
import { invitee, item, sampleRequest, TODAY } from './testData';

describe('summarizeRequest', () => {
  it('counts the items with a price from anyone and lists the ones that have none', () => {
    const board = summarizeRequest(sampleRequest(), TODAY);
    expect(board.totalItems).toBe(4);
    expect(board.pricedItems).toBe(3);
    expect(board.missing.map((missing) => missing.description)).toEqual(['Cruceta']);
    expect(progressText(board)).toBe('3 de 4 con precio');
  });

  it('says 98 of 100 with price', () => {
    const items = Array.from({ length: 100 }, (_, index) => item(`i${index}`, `Ítem ${index}`));
    const prices = Object.fromEntries(items.slice(0, 98).map((each) => [each.id, 10]));
    const board = summarizeRequest(sampleRequest({ items, invitees: [invitee('A', 'A', 'cotizo', prices)] }), TODAY);
    expect(progressText(board)).toBe('98 de 100 con precio');
    expect(board.missing).toHaveLength(2);
  });

  it('separates who did not answer, who confirmed and who declined', () => {
    const request = sampleRequest({
      invitees: [
        invitee('1', 'Uno', 'invitado'),
        invitee('2', 'Dos', 'sin-respuesta'),
        invitee('3', 'Tres', 'confirmo'),
        invitee('4', 'Cuatro', 'declino'),
        invitee('5', 'Cinco', 'cotizo', { a: 1 }),
      ],
    });
    const board = summarizeRequest(request, TODAY);
    expect(board.unanswered.map((each) => each.name)).toEqual(['Uno', 'Dos']);
    expect(board.awaiting.map((each) => each.name)).toEqual(['Tres']);
    expect(board.declined.map((each) => each.name)).toEqual(['Cuatro']);
  });

  it('counts the days to the answers deadline', () => {
    expect(summarizeRequest(sampleRequest(), TODAY).daysLeft).toBe(5);
    expect(summarizeRequest(sampleRequest({ responseDeadline: '2026-12-16' }), TODAY).daysLeft).toBe(-2);
  });

  it('warns that nobody can quote when every invitee declined or did not answer', () => {
    const none = sampleRequest({ invitees: [invitee('1', 'Uno', 'declino'), invitee('2', 'Dos', 'sin-respuesta')] });
    expect(summarizeRequest(none, TODAY).nobodyCanQuote).toBe(true);
    // Still waiting for an answer is not «nobody»: it can still come.
    expect(summarizeRequest(sampleRequest({ invitees: [invitee('1', 'Uno', 'declino'), invitee('2', 'Dos', 'invitado')] }), TODAY).nobodyCanQuote).toBe(false);
    expect(summarizeRequest(sampleRequest({ invitees: [] }), TODAY).nobodyCanQuote).toBe(false);
  });

  it('is urgent with 3 days or fewer and items missing, not with 4 or with nothing missing', () => {
    expect(summarizeRequest(sampleRequest({ responseDeadline: '2026-12-21' }), TODAY).urgent).toBe(true);
    expect(summarizeRequest(sampleRequest({ responseDeadline: '2026-12-22' }), TODAY).urgent).toBe(false);
    expect(summarizeRequest(sampleRequest({ responseDeadline: '2026-12-10' }), TODAY).urgent).toBe(true);
    const complete = sampleRequest({ responseDeadline: '2026-12-19', items: [item('a', 'Cerámica')] });
    expect(summarizeRequest(complete, TODAY).urgent).toBe(false);
  });

  it('does not count a price of an invitee that declined', () => {
    const request = sampleRequest({ invitees: [invitee('1', 'Uno', 'declino', { a: 10, b: 10, c: 10, d: 10 })] });
    expect(summarizeRequest(request, TODAY).pricedItems).toBe(0);
  });

  it('has no items: it says so instead of 0 of 0', () => {
    expect(progressText(summarizeRequest(sampleRequest({ items: [] }), TODAY))).toBe('Sin ítems');
  });
});

describe('texts', () => {
  it('writes the days left', () => {
    expect(daysLeftText(5)).toBe('Quedan 5 días');
    expect(daysLeftText(1)).toBe('Queda 1 día');
    expect(daysLeftText(0)).toBe('Vence hoy');
    expect(daysLeftText(-1)).toBe('Venció ayer');
    expect(daysLeftText(-3)).toBe('Venció hace 3 días');
  });

  it('writes the warning with the days and the missing items', () => {
    const missing = [item('d', 'Cruceta')];
    expect(urgentText({ daysLeft: 2, missing })).toBe('Quedan 2 días para el plazo de respuesta y faltan 1 ítem sin precio.');
    expect(urgentText({ daysLeft: 0, missing: [...missing, item('e', 'Otro')] })).toBe('El plazo de respuesta vence hoy y faltan 2 ítems sin precio.');
    expect(urgentText({ daysLeft: -4, missing })).toBe('El plazo de respuesta ya venció y faltan 1 ítem sin precio.');
  });
});

describe('priceOf', () => {
  it('is null when there is no price, never zero', () => {
    const who = invitee('1', 'Uno', 'cotizo', { a: 100, z: 0 });
    expect(priceOf(who, 'a')).toBe(100);
    expect(priceOf(who, 'b')).toBeNull();
    expect(priceOf(who, 'z')).toBeNull();
  });
});

describe('buildComparison', () => {
  const comparison = buildComparison(sampleRequest());
  const row = (id: string) => comparison.rows.find((each) => each.item.id === id)!;
  const lowest = (id: string) => row(id).cells.filter((cell) => cell.lowest).map((cell) => cell.invitee.id);

  it('has items as rows and the invitees that did not decline as columns', () => {
    expect(comparison.rows.map((each) => each.item.id)).toEqual(['a', 'b', 'c', 'd']);
    expect(comparison.columns.map((each) => each.id)).toEqual(['A', 'B', 'C']);
    const withDeclined = buildComparison(sampleRequest({ invitees: [invitee('1', 'Uno', 'cotizo', { a: 1 }), invitee('2', 'Dos', 'declino')] }));
    expect(withDeclined.columns.map((each) => each.id)).toEqual(['1']);
    expect(withDeclined.declined.map((each) => each.id)).toEqual(['2']);
  });

  it('marks the lowest price of each row', () => {
    expect(lowest('a')).toEqual(['A']);
    expect(lowest('b')).toEqual(['B']);
    expect(lowest('c')).toEqual(['A']);
  });

  it('marks every invitee that shares the lowest price', () => {
    const tie = buildComparison(sampleRequest({ invitees: [invitee('A', 'A', 'cotizo', { a: 5 }), invitee('B', 'B', 'cotizo', { a: 5 }), invitee('C', 'C', 'cotizo', { a: 6 })] }));
    expect(tie.rows[0].cells.filter((cell) => cell.lowest).map((cell) => cell.invitee.id)).toEqual(['A', 'B']);
  });

  it('leaves a cell without price as null and marks nothing in a row nobody priced', () => {
    expect(row('a').cells.find((cell) => cell.invitee.id === 'B')?.price).toBeNull();
    expect(row('d').cells.every((cell) => cell.price === null && !cell.lowest)).toBe(true);
  });

  it('counts what an invitee priced instead of adding it up', () => {
    const request = sampleRequest();
    expect(pricedBy(request.invitees[0], request.items)).toBe(3);
    expect(pricedBy(request.invitees[2], request.items)).toBe(0);
  });
});
