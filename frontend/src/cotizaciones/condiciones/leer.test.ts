// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { leerCondiciones } from './leer';
import { addBusinessDays, formatNumero, leerFecha, leerNumero } from './numeros';
import type { Condicion, ContextoLectura, TipoCondicion } from './types';

// 2026-12-19 is a Saturday; the quote arrived on Friday the 18th.
const CONTEXTO: ContextoLectura = { hoy: '2026-12-19', recibidoEl: '2026-12-18' };

const de = <T extends TipoCondicion>(texto: string, tipo: T, contexto: ContextoLectura = CONTEXTO) =>
  leerCondiciones(texto, contexto).filter((condicion): condicion is Extract<Condicion, { tipo: T }> => condicion.tipo === tipo);

const unica = <T extends TipoCondicion>(texto: string, tipo: T, contexto: ContextoLectura = CONTEXTO) => {
  const lista = de(texto, tipo, contexto);
  expect(lista, `«${texto}» debería leer una sola condición de ${tipo}`).toHaveLength(1);
  return lista[0];
};

describe('numbers in Chilean format', () => {
  it('reads thousands with a dot and decimals with a comma', () => {
    expect(leerNumero('1.020')).toBe(1020);
    expect(leerNumero('950,5')).toBe(950.5);
    expect(leerNumero('1.020,50')).toBe(1020.5);
    expect(leerNumero('$950')).toBe(950);
    expect(leerNumero('39.500')).toBe(39500);
    expect(leerNumero('abc')).toBeNull();
  });

  it('writes them the same way', () => {
    expect(formatNumero(1020)).toBe('1.020');
    expect(formatNumero(950.5)).toBe('950,5');
    expect(formatNumero(412000, 0)).toBe('412.000');
  });

  it('reads dates written in the usual ways', () => {
    expect(leerFecha('31-12-2026', '2026-12-19')).toBe('2026-12-31');
    expect(leerFecha('31/12/26', '2026-12-19')).toBe('2026-12-31');
    expect(leerFecha('31 de diciembre de 2026', '2026-12-19')).toBe('2026-12-31');
    // Without a year it is the next time that day comes.
    expect(leerFecha('05-01', '2026-12-19')).toBe('2027-01-05');
    expect(leerFecha('31-02-2026', '2026-12-19')).toBeNull();
  });

  it('counts business days without Saturdays and Sundays', () => {
    expect(addBusinessDays('2026-12-18', 1)).toBe('2026-12-21');
    expect(addBusinessDays('2026-12-18', 10)).toBe('2027-01-01');
    expect(addBusinessDays('2026-12-19', 1)).toBe('2026-12-21');
  });
});

describe('validity of the offer', () => {
  it.each([
    ['Oferta válida por 15 días.', 15, false],
    ['La oferta es válida por 15 días corridos', 15, false],
    ['Vigencia 15 días hábiles', 15, true],
    ['Validez: 30 días corridos', 30, false],
    ['Validez de la oferta: 30 días', 30, false],
    ['Esta cotización dura 15 días', 15, false],
    ['La oferta se mantiene por 3 semanas', 21, false],
    ['Cotización vigente por 1 mes', 30, false],
  ])('«%s»', (texto, dias, habiles) => {
    const validez = unica(texto, 'validez');
    expect(validez.valor).toMatchObject({ dias, habiles, fecha: null });
  });

  it('calculates the last day from the reception, counting business days apart', () => {
    expect(unica('Oferta válida por 15 días', 'validez').valor.vence).toBe('2027-01-02');
    expect(unica('Vigencia 10 días hábiles', 'validez').valor.vence).toBe('2027-01-01');
  });

  it('counts from today when the reception day is missing, and says so', () => {
    const validez = unica('Oferta válida por 15 días', 'validez', { hoy: '2026-12-19', recibidoEl: null });
    expect(validez.valor).toMatchObject({ vence: '2027-01-03', desdeHoy: true });
    expect(validez.avisos.join(' ')).toMatch(/desde hoy/);
  });

  it('says that holidays are not considered when the days are business days', () => {
    expect(unica('Vigencia 10 días hábiles', 'validez').avisos.join(' ')).toMatch(/feriados no se consideran/);
  });

  it('reads an offer valid until a date', () => {
    const validez = unica('Oferta válida hasta el 31-12-2026', 'validez');
    expect(validez.valor).toMatchObject({ fecha: '2026-12-31', vence: '2026-12-31', dias: null });
    expect(unica('Validez hasta el 15 de enero de 2027', 'validez').valor.vence).toBe('2027-01-15');
  });

  it('reads «dura» with less confidence than «válida por»', () => {
    expect(unica('Dura 15 días', 'validez').confianza).toBe('media');
    expect(unica('Oferta válida por 15 días', 'validez').confianza).toBe('alta');
  });

  it('keeps the exact piece of the text it came from', () => {
    const texto = 'Precios netos. Oferta válida por 15 días. Entrega en 3 días.';
    const validez = unica(texto, 'validez');
    expect(texto.slice(validez.inicio, validez.fin)).toBe(validez.fragmento);
    expect(validez.fragmento).toBe('válida por 15 días');
  });

  it.each([
    ['15 días de despacho'],
    ['La instalación dura 15 días'],
    ['La obra dura 3 semanas'],
    ['Garantía válida por 12 meses'],
    ['Plazo de pago 15 días'],
    ['Válida por 400 días'],
  ])('does not read «%s» as validity', (texto) => {
    expect(de(texto, 'validez')).toEqual([]);
  });
});

describe('exchange rate assumed', () => {
  it.each([
    ['dólar a 950', 'USD', 950],
    ['Precios considerados con dólar a 950, pueden variar', 'USD', 950],
    ['El precio considerado es 950 el dólar', 'USD', 950],
    ['Considerando 950 pesos por dólar', 'USD', 950],
    ['USD 950', 'USD', 950],
    ['TC $950', 'USD', 950],
    ['Tipo de cambio considerado: 950,5', 'USD', 950.5],
    ['Euro a 1.020', 'EUR', 1020],
    ['UF a 39.500', 'UF', 39500],
  ])('«%s»', (texto, moneda, valor) => {
    expect(unica(texto, 'tipo-cambio').valor).toMatchObject({ moneda, valor, delDia: false });
  });

  it('reads «UF del día» as the rate of the day, with no number', () => {
    expect(unica('Valores en UF del día', 'tipo-cambio').valor).toEqual({ moneda: 'UF', valor: null, delDia: true });
  });

  it('is sure about «dólar a 950» and not about a bare «USD 950»', () => {
    expect(unica('dólar a 950', 'tipo-cambio').confianza).toBe('alta');
    expect(unica('USD 950', 'tipo-cambio').confianza).toBe('media');
  });

  it('takes the euro in a «TC» when the sentence talks about euros', () => {
    expect(unica('TC euro 1.020', 'tipo-cambio').valor).toMatchObject({ moneda: 'EUR', valor: 1020 });
  });

  it.each([['Total USD 15.000 por el lote'], ['El dólar sube y baja'], ['Precio UF 3,5 el m²'], ['Valor del dólar'], ['USD 12']])(
    'does not read «%s» as a rate',
    (texto) => {
      expect(de(texto, 'tipo-cambio')).toEqual([]);
    },
  );
});

describe('price subject to change', () => {
  it.each([
    ['El precio puede variar', 'variar'],
    ['Precios considerados con dólar a 950, pueden variar', 'variar'],
    ['Sujeto a variación', 'variar'],
    ['Precio sujeto a variaciones del dólar', 'variar'],
    ['Precios referenciales', 'referencial'],
    ['Los valores son referenciales', 'referencial'],
    ['Se reajusta según IPC', 'reajuste'],
    ['Sujeto a stock', 'stock'],
    ['Sujeto a disponibilidad de stock', 'stock'],
  ])('«%s»', (texto, motivo) => {
    expect(unica(texto, 'variacion').valor.motivo).toBe(motivo);
  });

  it.each([['Precios fijos, no sujetos a variación'], ['Precio no puede variar'], ['Sin reajuste ni variaciones'], ['El precio es fijo']])(
    'does not read «%s» as variable',
    (texto) => {
      expect(de(texto, 'variacion')).toEqual([]);
    },
  );
});

describe('delivery time', () => {
  it.each([
    ['Entrega en 20 días', 20, false],
    ['Despacho 2 semanas', 14, false],
    ['Plazo de entrega: 10 días hábiles', 10, true],
    ['Entrega en 2 a 3 semanas', 21, false],
    ['Se despacha en 5 días', 5, false],
    ['15 días de despacho', 15, false],
  ])('«%s»', (texto, dias, habiles) => {
    expect(unica(texto, 'entrega').valor).toEqual({ dias, habiles });
  });

  it('is less sure when the days come before the word', () => {
    expect(unica('15 días de despacho', 'entrega').confianza).toBe('media');
    expect(unica('Entrega en 20 días', 'entrega').confianza).toBe('alta');
  });

  it('does not read a validity as a delivery', () => {
    expect(de('Oferta válida por 15 días', 'entrega')).toEqual([]);
  });
});

describe('payment and advance', () => {
  it.each([
    ['50 % anticipo', { forma: 'anticipo', porcentaje: 50, dias: null }],
    ['50% de anticipo', { forma: 'anticipo', porcentaje: 50, dias: null }],
    ['Anticipo del 30 %', { forma: 'anticipo', porcentaje: 30, dias: null }],
    ['Pago a 30 días', { forma: 'plazo', porcentaje: null, dias: 30 }],
    ['Forma de pago: 60 días fecha factura', { forma: 'plazo', porcentaje: null, dias: 60 }],
    ['Pago al contado', { forma: 'contado', porcentaje: null, dias: null }],
    ['Forma de pago: contado', { forma: 'contado', porcentaje: null, dias: null }],
    ['Pago contra entrega', { forma: 'contra-entrega', porcentaje: null, dias: null }],
  ])('«%s»', (texto, valor) => {
    expect(unica(texto, 'pago').valor).toEqual(valor);
  });

  it('reads advance and balance as two conditions', () => {
    const pagos = de('50 % anticipo y saldo a 30 días', 'pago');
    expect(pagos.map((pago) => pago.valor.forma).sort()).toEqual(['anticipo', 'plazo']);
  });

  it.each([['50 % de descuento'], ['Plazo de entrega a 30 días'], ['Anticipo a convenir']])('does not read «%s» as a payment', (texto) => {
    expect(de(texto, 'pago')).toEqual([]);
  });
});

describe('IVA', () => {
  it.each([
    ['Valores netos', false],
    ['Precios netos', false],
    ['IVA no incluido', false],
    ['No incluye IVA', false],
    ['Precios + IVA', false],
    ['IVA incluido', true],
    ['Los precios incluyen IVA', true],
    ['Precios con IVA', true],
  ])('«%s»', (texto, incluido) => {
    expect(unica(texto, 'iva').valor).toEqual({ incluido });
  });

  it('is one condition when it is said twice in the same way, and not an exclusion', () => {
    const texto = 'Valores netos, IVA no incluido.';
    expect(de(texto, 'iva')).toHaveLength(1);
    expect(de('No incluye IVA', 'exclusion')).toEqual([]);
    expect(de('IVA no incluido', 'exclusion')).toEqual([]);
  });

  it('does not read a net weight as net prices', () => {
    expect(de('Peso neto 25 kg', 'iva')).toEqual([]);
  });
});

describe('exclusions', () => {
  it.each([
    ['No incluye flete', ['flete']],
    ['No incluye instalación', ['instalación']],
    ['No incluye flete a obra', ['flete a obra']],
    ['No incluye flete ni instalación', ['flete', 'instalación']],
    ['Excluye descarga y montaje', ['descarga', 'montaje']],
    ['Sin flete', ['flete']],
    ['Instalación no incluida', ['Instalación']],
  ])('«%s»', (texto, conceptos) => {
    expect(unica(texto, 'exclusion').valor.conceptos).toEqual(conceptos);
  });

  it('does not read what is included as an exclusion', () => {
    expect(de('Incluye flete a obra', 'exclusion')).toEqual([]);
  });
});

describe('a whole note', () => {
  it('reads the first example of the seed', () => {
    const texto = 'Oferta válida por 15 días. Precios considerados con dólar a 950, pueden variar. No incluye flete a obra.';
    const tipos = leerCondiciones(texto, CONTEXTO).map((condicion) => condicion.tipo);
    expect(tipos).toEqual(['validez', 'tipo-cambio', 'variacion', 'exclusion']);
  });

  it('reads the second example of the seed', () => {
    const texto = 'Valores netos, IVA no incluido. Validez 30 días corridos. Entrega en 10 días hábiles. 50 % anticipo.';
    const condiciones = leerCondiciones(texto, CONTEXTO);
    expect(condiciones.map((condicion) => condicion.tipo)).toEqual(['iva', 'validez', 'entrega', 'pago']);
    expect(condiciones.find((condicion) => condicion.tipo === 'validez')?.valor).toMatchObject({ dias: 30 });
    expect(condiciones.find((condicion) => condicion.tipo === 'entrega')?.valor).toEqual({ dias: 10, habiles: true });
  });

  it('reads the phrase the Dirección asked for: «dura 15 días y el precio considerado es 950 el dólar (puede variar)»', () => {
    const texto = 'La cotización dura 15 días y el precio considerado es 950 el dólar (puede variar).';
    const condiciones = leerCondiciones(texto, CONTEXTO);
    expect(condiciones.map((condicion) => condicion.etiqueta)).toEqual(['Validez: 15 días corridos', 'Dólar a $950', 'Precio puede variar']);
    expect(condiciones[1].fragmento).toBe('el precio considerado es 950 el dólar');
  });

  it('points every condition to its piece of the text, with accents and capitals as written', () => {
    const texto = 'OFERTA VÁLIDA POR 15 DÍAS.\nEntrega en 20 días. No incluye instalación; IVA incluido';
    const condiciones = leerCondiciones(texto, CONTEXTO);
    expect(condiciones.length).toBeGreaterThanOrEqual(4);
    for (const condicion of condiciones) {
      expect(texto.slice(condicion.inicio, condicion.fin)).toBe(condicion.fragmento);
      expect(condicion.fin).toBeGreaterThan(condicion.inicio);
    }
  });

  it('returns nothing for an empty text or for one without conditions', () => {
    expect(leerCondiciones('', CONTEXTO)).toEqual([]);
    expect(leerCondiciones('   \n ', CONTEXTO)).toEqual([]);
    expect(leerCondiciones('Gracias por considerarnos, quedamos atentos.', CONTEXTO)).toEqual([]);
  });

  it('writes a readable tag for each one', () => {
    const texto = 'Oferta válida por 15 días. Dólar a 950. Puede variar. Entrega en 20 días. 50 % anticipo. Valores netos. No incluye flete.';
    expect(leerCondiciones(texto, CONTEXTO).map((condicion) => condicion.etiqueta)).toEqual([
      'Validez: 15 días corridos',
      'Dólar a $950',
      'Precio puede variar',
      'Entrega: 20 días corridos',
      'Anticipo 50 %',
      'Valores netos, sin IVA',
      'No incluye: flete',
    ]);
  });
});
