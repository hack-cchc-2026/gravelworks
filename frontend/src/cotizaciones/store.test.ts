import { beforeEach, describe, expect, it, vi } from 'vitest';
import { summarizeRequest } from './board';
import { exampleState } from './example';
import { addRequest } from './model';
import { createLocalStorageCotizacionesStore, readState } from './store';
import { sampleRequest, TODAY } from './testData';

beforeEach(() => localStorage.clear());

describe('createLocalStorageCotizacionesStore', () => {
  it('starts empty and saves under gw:cotizaciones:<projectId>', () => {
    const store = createLocalStorageCotizacionesStore(localStorage);
    expect(store.get('p-1')).toEqual({ requests: [] });
    store.update('p-1', (state) => addRequest(state, sampleRequest()));
    const saved = JSON.parse(localStorage.getItem('gw:cotizaciones:p-1') ?? 'null');
    expect(saved.requests[0].name).toBe('Cerámica de prueba');
    expect(localStorage.getItem('gw:cotizaciones:p-2')).toBeNull();
  });

  it('reads back what another store saved', () => {
    createLocalStorageCotizacionesStore(localStorage).update('p-1', (state) => addRequest(state, sampleRequest()));
    expect(createLocalStorageCotizacionesStore(localStorage).get('p-1').requests).toEqual([sampleRequest()]);
  });

  it('tells the listeners, and keeps the same object while nothing changes', () => {
    const store = createLocalStorageCotizacionesStore(localStorage);
    const listener = vi.fn();
    const stop = store.subscribe('p-1', listener);
    const first = store.get('p-1');
    expect(store.get('p-1')).toBe(first);
    store.update('p-1', (state) => addRequest(state, sampleRequest()));
    expect(listener).toHaveBeenCalledTimes(1);
    store.update('p-1', (state) => state);
    expect(listener).toHaveBeenCalledTimes(1);
    stop();
  });

  it('keeps working in memory when the browser refuses to save', () => {
    const broken = {
      getItem: () => null,
      setItem: () => {
        throw new Error('full');
      },
    } as unknown as Storage;
    const store = createLocalStorageCotizacionesStore(broken);
    store.update('p-1', (state) => addRequest(state, sampleRequest()));
    expect(store.get('p-1').requests).toHaveLength(1);
  });

  it('shows the seed only while nothing was saved, and keeps what the person changed', () => {
    const seed = { seed: () => exampleState(TODAY) };
    const store = createLocalStorageCotizacionesStore(localStorage, seed);
    const total = exampleState(TODAY).requests.length;
    expect(store.get('p-1').requests).toHaveLength(total);
    expect(localStorage.getItem('gw:cotizaciones:p-1')).toBeNull();
    store.update('p-1', (state) => ({ requests: state.requests.slice(1) }));
    expect(createLocalStorageCotizacionesStore(localStorage, seed).get('p-1').requests).toHaveLength(total - 1);
    // Deleting all of them leaves it empty: the example does not come back.
    store.update('p-1', () => ({ requests: [] }));
    expect(createLocalStorageCotizacionesStore(localStorage, seed).get('p-1').requests).toEqual([]);
  });

  it('has no seed by default', () => {
    expect(createLocalStorageCotizacionesStore(localStorage).get('p-9').requests).toEqual([]);
  });
});

describe('readState', () => {
  it('drops what does not have the shape of a request and keeps the rest', () => {
    const raw = JSON.stringify({
      requests: [
        sampleRequest(),
        { id: 'x', kind: 'otra', name: 'sin tipo' },
        { id: 'y', kind: 'materiales', name: 'fecha mala', closingDate: 'mañana', confirmBy: '2026-12-21', responseDeadline: '2026-12-23' },
        'basura',
      ],
    });
    expect(readState(raw)?.requests.map((each) => each.id)).toEqual(['r-1']);
  });

  it('cleans the prices: zero, negative and text are not prices', () => {
    const dirty = sampleRequest();
    dirty.invitees[0] = { ...dirty.invitees[0], prices: { a: 10, b: 0, c: -1, d: 'x' as unknown as number } };
    expect(readState(JSON.stringify({ requests: [dirty] }))?.requests[0].invitees[0].prices).toEqual({ a: 10 });
  });

  it('survives a broken file', () => {
    expect(readState('{no es json')).toEqual({ requests: [] });
    expect(readState(null)).toBeNull();
  });
});

describe('exampleState', () => {
  const [ceramic, plumbing] = exampleState(TODAY).requests;

  it('has the tile request with three suppliers: one priced everything, one part, one did not answer', () => {
    expect(ceramic).toMatchObject({ kind: 'materiales', name: 'Terminaciones: cerámica de piso' });
    expect(ceramic.invitees).toHaveLength(3);
    const [all, part, none] = ceramic.invitees;
    expect(Object.keys(all.prices)).toHaveLength(ceramic.items.length);
    expect(Object.keys(part.prices).length).toBeGreaterThan(0);
    expect(Object.keys(part.prices).length).toBeLessThan(ceramic.items.length);
    expect(none).toMatchObject({ status: 'sin-respuesta', prices: {} });
  });

  it('has the plumbing request with four invitees, two that declined, and items still without price', () => {
    expect(plumbing).toMatchObject({ kind: 'especialidad', name: 'Especialidad: instalaciones sanitarias' });
    expect(plumbing.invitees).toHaveLength(4);
    expect(plumbing.invitees.filter((each) => each.status === 'declino')).toHaveLength(2);
    expect(summarizeRequest(plumbing, TODAY).missing.length).toBeGreaterThan(0);
  });

  it('counts its dates from today and keeps them in order', () => {
    for (const request of exampleState(TODAY).requests) {
      expect(request.confirmBy <= request.responseDeadline && request.responseDeadline <= request.closingDate).toBe(true);
    }
    // The first two are open and count forward; the supply rounds of the last month may already have closed.
    for (const request of exampleState(TODAY).requests.slice(0, 2)) expect(request.confirmBy >= TODAY).toBe(true);
  });
});

describe('readState with specialty, validity and rental', () => {
  it('keeps the specialty and validity of an invitee and the rental terms of an item, and drops what is not valid', () => {
    const raw = JSON.stringify({
      requests: [
        {
          id: 'r-1',
          kind: 'maquinaria',
          name: 'Grúa',
          closingDate: '2027-01-17',
          confirmBy: '2026-12-21',
          responseDeadline: '2026-12-23',
          items: [
            { id: 'a', description: 'Grúa torre', spec: '', unit: 'mes', quantity: 8, link: null, rental: { basis: 'mes', operator: true, equipment: 1, period: 8 } },
            { id: 'b', description: 'Otra', spec: '', unit: 'día', quantity: null, link: null, rental: { basis: 'semana', operator: true, equipment: 0, period: -1 } },
          ],
          invitees: [
            { id: 'i', name: 'Arrendador', status: 'cotizo', receivedAt: '2026-12-10', prices: { a: 7000000 }, specialty: ' Grúas torre ', validUntil: '2026-12-31' },
            { id: 'j', name: 'Sin campos', status: 'invitado', prices: {}, validUntil: '2026-02-31' },
          ],
        },
      ],
    });
    const [saved] = readState(raw)?.requests ?? [];
    expect(saved?.kind).toBe('maquinaria');
    expect(saved?.items[0]?.rental).toEqual({ basis: 'mes', operator: true, equipment: 1, period: 8 });
    expect(saved?.items[1]?.rental).toBeUndefined();
    expect(saved?.invitees[0]).toMatchObject({ specialty: 'Grúas torre', validUntil: '2026-12-31' });
    expect(saved?.invitees[1]).not.toHaveProperty('specialty');
    expect(saved?.invitees[1]).not.toHaveProperty('validUntil');
  });
});
