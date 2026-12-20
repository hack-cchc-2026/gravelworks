// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { Invitee, QuoteRequest } from '../model';
import { invitee, item, sampleRequest } from '../testData';
import { alertasDeCondiciones, alertasDeInvitado, alertasGenerales, type ContextoAlertas } from './alertas';
import { condicionesDe } from './corregir';

const HOY = '2026-12-19';

const contexto = (over: Partial<ContextoAlertas> = {}): ContextoAlertas => ({ hoy: HOY, cierre: '2027-01-05', tiposDeCambio: {}, ...over });

/** One request with one supplier and the given notes. The supplier quoted one item of 13.045.000, so 950 to 980 weighs about 412.000. */
function solicitud(notas: string, over: Partial<Invitee> = {}, request: Partial<QuoteRequest> = {}): QuoteRequest {
  return sampleRequest({
    items: [item('a', 'Cerámica de piso', { quantity: 1 }), item('b', 'Adhesivo', { quantity: 10 })],
    invitees: [invitee('A', 'Ferretería X', 'cotizo', { a: 13_045_000 }, { notes: notas, receivedAt: '2026-12-19', ...over })],
    ...request,
  });
}

describe('offer that expires before the close', () => {
  it('says it with the dates and what to ask', () => {
    const [alerta] = alertasDeCondiciones(solicitud('Oferta válida por 15 días'), contexto());
    expect(alerta).toMatchObject({
      tipo: 'vence-antes-del-cierre',
      tone: 'danger',
      inviteeId: 'A',
      texto: 'La cotización de Ferretería X vence el 03-01, antes del cierre del 05-01. Pide extender la validez.',
    });
  });

  it('does not warn when it lasts until the close or beyond', () => {
    expect(alertasDeCondiciones(solicitud('Oferta válida por 17 días'), contexto())).toEqual([]);
    expect(alertasDeCondiciones(solicitud('Oferta válida por 30 días'), contexto())).toEqual([]);
  });

  it('uses the close of Gestión when it is given, and the one of the request when it is not', () => {
    const request = solicitud('Oferta válida por 15 días', {}, { closingDate: '2027-01-02' });
    expect(alertasDeCondiciones(request, contexto({ cierre: null }))).toEqual([]);
    expect(alertasDeCondiciones(request, contexto({ cierre: '2027-02-01' }))[0].texto).toContain('antes del cierre del 01-02');
  });

  it('counts from today when the reception day is missing, and tells it in the detail', () => {
    const [alerta] = alertasDeCondiciones(solicitud('Oferta válida por 10 días', { receivedAt: null }), contexto());
    expect(alerta.texto).toContain('vence el 29-12');
    expect(alerta.detalle.join(' ')).toMatch(/desde hoy/);
  });

  it('says where it was read', () => {
    const [alerta] = alertasDeCondiciones(solicitud('Oferta válida por 15 días'), contexto());
    expect(alerta.detalle[0]).toBe('Dice: «válida por 15 días».');
  });
});

describe('offer about to expire', () => {
  it.each([
    ['Oferta válida por 5 días', 'vence el 24-12 (en 5 días)'],
    ['Oferta válida por 1 días', 'vence el 20-12 (mañana)'],
  ])('«%s»', (notas, esperado) => {
    const alertas = alertasDeCondiciones(solicitud(notas), contexto());
    const pronto = alertas.find((alerta) => alerta.tipo === 'vence-pronto');
    expect(pronto?.texto).toContain(esperado);
    expect(pronto?.tone).toBe('warning');
  });

  it('is not about to expire with 6 days left', () => {
    expect(alertasDeCondiciones(solicitud('Oferta válida por 6 días'), contexto({ cierre: '2026-12-20' })).filter((alerta) => alerta.tipo === 'vence-pronto')).toEqual([]);
  });

  it('says it expired already, and does not repeat it as «before the close»', () => {
    const alertas = alertasDeCondiciones(solicitud('Oferta válida por 10 días', { receivedAt: '2026-12-01' }), contexto());
    expect(alertas).toHaveLength(1);
    expect(alertas[0]).toMatchObject({ tipo: 'vence-pronto', tone: 'danger' });
    expect(alertas[0].texto).toBe('La cotización de Ferretería X venció el 11-12 (hace 8 días). Pide una cotización vigente.');
  });
});

describe('exchange rate that moved', () => {
  const dolar = (hoy: number) => contexto({ tiposDeCambio: { USD: hoy } });

  it('gives the example: dollar at 950, today at 980', () => {
    const [alerta] = alertasDeCondiciones(solicitud('Precios considerados con dólar a 950'), dolar(980));
    expect(alerta.tipo).toBe('tipo-de-cambio');
    expect(alerta.texto).toBe('Ferretería X cotizó con dólar a 950; hoy está a 980: +3,2 %, unos +$412.000 en sus ítems.');
    expect(alerta.itemIds).toEqual(['a']);
  });

  it('gives the negative effect when the rate went down', () => {
    const [alerta] = alertasDeCondiciones(solicitud('Dólar a 950'), dolar(900));
    expect(alerta.texto).toContain('-5,3 %');
    expect(alerta.texto).toContain('unos -$687.000');
  });

  it('only warns above 3 %', () => {
    expect(alertasDeCondiciones(solicitud('Dólar a 950'), dolar(978.5))).toEqual([]);
    expect(alertasDeCondiciones(solicitud('Dólar a 950'), dolar(979))).toHaveLength(1);
    expect(alertasDeCondiciones(solicitud('Dólar a 950'), dolar(950))).toEqual([]);
  });

  it('says nothing until the rate of today is written', () => {
    expect(alertasDeCondiciones(solicitud('Dólar a 950'), contexto())).toEqual([]);
    expect(alertasDeCondiciones(solicitud('Dólar a 950'), contexto({ tiposDeCambio: { USD: null } }))).toEqual([]);
    expect(alertasDeCondiciones(solicitud('Dólar a 950'), contexto({ tiposDeCambio: { EUR: 1100 } }))).toEqual([]);
  });

  it('compares the euro with the euro', () => {
    const [alerta] = alertasDeCondiciones(solicitud('Euro a 1.020'), contexto({ tiposDeCambio: { EUR: 1100, USD: 950 } }));
    expect(alerta.texto).toContain('cotizó con euro a 1.020; hoy está a 1.100: +7,8 %');
  });

  it('has nothing to compare for «UF del día»', () => {
    expect(alertasDeCondiciones(solicitud('Valores en UF del día'), contexto({ tiposDeCambio: { UF: 39000 } }))).toEqual([]);
  });

  it('does not sum the items without quantity, and says it', () => {
    const request = solicitud('Dólar a 950');
    request.items = [item('a', 'Cerámica de piso', { quantity: 1 }), item('b', 'Adhesivo', { quantity: null })];
    request.invitees = [{ ...request.invitees[0], prices: { a: 13_045_000, b: 5000 } }];
    const [alerta] = alertasDeCondiciones(request, dolar(980));
    expect(alerta.texto).toBe('Ferretería X cotizó con dólar a 950; hoy está a 980: +3,2 %, unos +$412.000 en sus ítems (1 ítem sin cantidad no se suma).');
  });

  it('does not invent an effect when there are no prices', () => {
    const request = solicitud('Dólar a 950');
    request.invitees = [{ ...request.invitees[0], prices: {} }];
    const [alerta] = alertasDeCondiciones(request, dolar(980));
    expect(alerta.texto).toBe('Ferretería X cotizó con dólar a 950; hoy está a 980: +3,2 %. Todavía no hay precios para calcular el efecto.');
  });

  it('asks again when the rate of today changes', () => {
    const uno = alertasDeCondiciones(solicitud('Dólar a 950'), dolar(980))[0];
    const otro = alertasDeCondiciones(solicitud('Dólar a 950'), dolar(1000))[0];
    expect(uno.id).not.toBe(otro.id);
  });
});

describe('price that can change', () => {
  it('names the partida that uses the price when the itemizado has it', () => {
    const request = solicitud('Precios referenciales');
    request.items = [item('a', 'Cerámica de piso', { quantity: 1, link: { conditionId: 'c1', qkey: 'area', partida: 'Piso', kind: 'Área' } }), item('b', 'Adhesivo')];
    const [alerta] = alertasDeCondiciones(request, contexto({ preciosItemizado: { 'c1|area': 13_045_000 } }));
    expect(alerta).toMatchObject({ tipo: 'precio-variable', itemIds: ['a'] });
    expect(alerta.texto).toBe('El precio de Ferretería X es referencial y lo usa Cerámica de piso. Confírmalo antes de adjudicar.');
  });

  it('is about the whole quote when no partida uses it', () => {
    const [alerta] = alertasDeCondiciones(solicitud('Los precios pueden variar'), contexto());
    expect(alerta.itemIds).toEqual([]);
    expect(alerta.texto).toBe('El precio de Ferretería X puede variar. Confírmalo antes de usarlo.');
  });
});

describe('what the quote does not include', () => {
  it('gives one alert per exclusion', () => {
    const [alerta] = alertasDeCondiciones(solicitud('No incluye flete a obra.'), contexto());
    expect(alerta).toMatchObject({ tipo: 'exclusion', inviteeId: 'A' });
    expect(alerta.texto).toBe('Ferretería X no incluye flete a obra. Considéralo al comparar con las otras cotizaciones.');
  });
});

describe('IVA that is not counted the same way', () => {
  const dos = (a: string, b: string) =>
    sampleRequest({
      invitees: [invitee('A', 'Proveedor A', 'cotizo', { a: 100 }, { notes: a }), invitee('B', 'Proveedor B', 'cotizo', { a: 90 }, { notes: b }), invitee('C', 'Proveedor C', 'sin-respuesta')],
    });

  it('warns when one is net and the other has IVA', () => {
    const alertas = alertasDeCondiciones(dos('Valores netos', 'IVA incluido'), contexto());
    expect(alertasGenerales(alertas)).toHaveLength(1);
    expect(alertas[0].texto).toBe('Las cotizaciones no cuentan el IVA igual: valores netos en Proveedor A y con IVA en Proveedor B. Compáralas con el mismo criterio.');
  });

  it('does not warn when they are the same, or when only one says it', () => {
    expect(alertasDeCondiciones(dos('Valores netos', 'IVA no incluido'), contexto())).toEqual([]);
    expect(alertasDeCondiciones(dos('Valores netos', 'Entrega en 3 días'), contexto())).toEqual([]);
  });
});

describe('who is counted', () => {
  it('leaves out invitees that declined and notes without conditions', () => {
    const request = sampleRequest({
      invitees: [
        invitee('A', 'Proveedor A', 'declino', {}, { notes: 'Oferta válida por 1 días. No incluye flete' }),
        invitee('B', 'Proveedor B', 'cotizo', { a: 1 }, { notes: 'Gracias por invitarnos' }),
        invitee('C', 'Proveedor C', 'cotizo', { a: 1 }),
      ],
    });
    expect(alertasDeCondiciones(request, contexto())).toEqual([]);
  });

  it('sorts the serious ones first and groups them by invitee', () => {
    const request = sampleRequest({
      invitees: [invitee('A', 'Proveedor A', 'cotizo', { a: 1 }, { notes: 'No incluye flete' }), invitee('B', 'Proveedor B', 'cotizo', { a: 1 }, { notes: 'Válida por 3 días', receivedAt: HOY })],
    });
    const alertas = alertasDeCondiciones(request, contexto());
    expect(alertas[0].tone).toBe('danger');
    expect(alertasDeInvitado(alertas, 'A').map((alerta) => alerta.tipo)).toEqual(['exclusion']);
    expect(alertasDeInvitado(alertas, 'B').map((alerta) => alerta.tipo)).toEqual(['vence-antes-del-cierre', 'vence-pronto']);
  });
});

describe('dismissed and corrected', () => {
  it('leaves out the alerts that were dismissed', () => {
    const request = solicitud('Oferta válida por 15 días. No incluye flete.');
    const todas = alertasDeCondiciones(request, contexto());
    expect(todas).toHaveLength(2);
    const sin = alertasDeCondiciones(request, contexto({ descartadas: new Set([todas[0].id]) }));
    expect(sin.map((alerta) => alerta.id)).toEqual([todas[1].id]);
  });

  it('forgets a condition marked «No es una condición»', () => {
    const request = solicitud('No incluye flete.');
    const [exclusion] = condicionesDe('No incluye flete.', { hoy: HOY, recibidoEl: HOY });
    const alertas = alertasDeCondiciones(request, contexto({ correcciones: { A: { [exclusion.clave]: { ignorar: true } } } }));
    expect(alertas).toEqual([]);
  });

  it('uses the value the person corrected', () => {
    const request = solicitud('Oferta válida por 15 días');
    const [validez] = condicionesDe('Oferta válida por 15 días', { hoy: HOY, recibidoEl: HOY });
    expect(alertasDeCondiciones(request, contexto({ correcciones: { A: { [validez.clave]: { numero: 30 } } } }))).toEqual([]);
    const dolar = solicitud('Dólar a 950');
    const [cambio] = condicionesDe('Dólar a 950', { hoy: HOY, recibidoEl: HOY });
    const [alerta] = alertasDeCondiciones(dolar, contexto({ tiposDeCambio: { USD: 980 }, correcciones: { A: { [cambio.clave]: { numero: 900 } } } }));
    expect(alerta.texto).toContain('cotizó con dólar a 900; hoy está a 980: +8,9 %');
  });
});
