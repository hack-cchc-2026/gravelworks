import { avisosEntrega, avisosValidez, completarValidez, etiquetaDe } from './describir';
import { leerFecha, leerNumero, MESES_PATRON, NUMERO } from './numeros';
import type {
  Condicion,
  Confianza,
  ContextoLectura,
  FormaPago,
  Moneda,
  MotivoVariacion,
  TipoYValor,
  ValorEntrega,
  ValorValidez,
} from './types';

/**
 * Reads the conditions written in the notes of a quote. It is deterministic: rules in Spanish over the text, no model.
 * Every condition carries the exact piece of the text it came from (`texto.slice(inicio, fin) === fragmento`), so the screen
 * can show where it was read. Nothing here changes a price: it only says what the quote says.
 */
export function leerCondiciones(texto: string, contexto: ContextoLectura): Condicion[] {
  if (texto.trim() === '') return [];
  const plegado = plegar(texto);
  const crudos: Crudo[] = [
    ...leerValidez(plegado, contexto),
    ...leerTipoCambio(plegado),
    ...leerVariacion(plegado),
    ...leerEntrega(plegado),
    ...leerPago(plegado),
    ...leerIva(plegado),
    ...leerExclusiones(plegado, texto),
  ];
  return resolver(crudos, texto, plegado);
}

// --- Text without accents or capitals, of the same length as the original, so the positions are the same ---

/** The text in lowercase and without accents, character by character: the result has the same length, so an index in one is an index in the other. */
export function plegar(texto: string): string {
  let salida = '';
  for (const caracter of texto) {
    if (caracter === '\u00a0' || caracter === '\t' || caracter === '\r') {
      salida += ' ';
      continue;
    }
    const base = caracter.normalize('NFD')[0] ?? caracter;
    const bajo = base.toLowerCase();
    // A character that lowercases or decomposes into several would move every index after it: it stays as it is.
    salida += bajo.length === caracter.length ? bajo : caracter;
  }
  return salida;
}

// --- Matches ---

type Crudo = TipoYValor & {
  inicio: number;
  fin: number;
  confianza: Confianza;
  avisos?: string[];
};

type Coincidencia = { inicio: number; fin: number; grupos: Record<string, string | undefined> };

function coincidencias(patron: string, plegado: string): Coincidencia[] {
  const re = new RegExp(patron, 'g');
  const encontradas: Coincidencia[] = [];
  for (let m = re.exec(plegado); m !== null; m = re.exec(plegado)) {
    if (m[0] === '') {
      re.lastIndex += 1;
      continue;
    }
    // The match never ends in a space or a mark of punctuation that is not part of what was said.
    let fin = m.index + m[0].length;
    while (fin > m.index && /[\s,;:]/.test(plegado[fin - 1])) fin -= 1;
    encontradas.push({ inicio: m.index, fin, grupos: { ...m.groups } });
  }
  return encontradas;
}

const FIN_DE_CLAUSULA = /\.(?!\d)|[;\n]/g;

/** The clause (between full stops, semicolons or line breaks) that contains the position. */
function clausula(plegado: string, indice: number): string {
  let inicio = 0;
  let fin = plegado.length;
  FIN_DE_CLAUSULA.lastIndex = 0;
  for (let m = FIN_DE_CLAUSULA.exec(plegado); m !== null; m = FIN_DE_CLAUSULA.exec(plegado)) {
    if (m.index < indice) inicio = m.index + 1;
    else {
      fin = m.index;
      break;
    }
  }
  return plegado.slice(inicio, fin);
}

/** «no», «sin» or «ni» a few words before the position: the phrase is denied («no está sujeto a variación»). */
function negadoAntes(plegado: string, indice: number): boolean {
  const antes = plegado.slice(Math.max(0, indice - 30), indice);
  const clausulaAntes = antes.split(/\.(?!\d)|[;\n,]/).pop() ?? '';
  return /(?:^|\s)(?:no|sin|ni|nunca)\s+(?:\S+\s+){0,2}$/.test(clausulaAntes);
}

const dentro = (valor: number, minimo: number, maximo: number) => valor >= minimo && valor <= maximo;

// --- Validity of the offer ---

const UNIDAD = String.raw`(?<unidad>dias?|semanas?|meses|mes)(?![a-z])`;
const TIPO_DIAS = String.raw`(?:\s+(?:de\s+)?(?<tipo>habiles|corridos?|calendarios?|laborales|laborables))?`;
const FECHA = String.raw`(?<fecha>\d{1,2}[-/.]\d{1,2}(?:[-/.]\d{2,4})?|\d{1,2}\s+de\s+(?:${MESES_PATRON})(?:\s+(?:de|del)\s+\d{4})?)`;
const PALABRA_OFERTA = /\b(?:oferta|cotizacion|propuesta|presupuesto|precios?|valores?)\b/;
const OTRA_COSA = /\b(?:garantia|instalacion|montaje|ejecucion|vida\s+util|fabricacion|despacho|entrega|obra|trabajos?|faena)\b/;

const PATRONES_VALIDEZ: { patron: string; alta: boolean }[] = [
  // «válida por 15 días», «vigente por 30 días corridos», «oferta válida 15 días»
  {
    patron: String.raw`(?<![a-z])(?:valid[ao]s?|vigentes?)\s+(?:(?:por|durante)\s+(?:un\s+(?:plazo|periodo)\s+de\s+|un\s+)?)?(?<num>${NUMERO})\s*${UNIDAD}${TIPO_DIAS}`,
    alta: true,
  },
  // «validez: 30 días corridos», «vigencia 15 días hábiles», «validez de la oferta: 15 días»
  {
    patron: String.raw`(?<![a-z])(?:validez|vigencia)(?:\s+(?:de\s+)?(?:la\s+|esta\s+|los\s+)?(?:oferta|cotizacion|propuesta|presupuesto|precios?))?\s*(?:[:=-]|de|son|es)?\s*(?<num>${NUMERO})\s*${UNIDAD}${TIPO_DIAS}`,
    alta: true,
  },
  // «dura 15 días», «se mantiene por 15 días»: it needs words of the offer around, or nothing that says it is another thing
  {
    patron: String.raw`(?<![a-z])(?:dura|durara|duran|se\s+mantiene(?:\s+vigente)?\s+por|se\s+mantendra\s+por|mantiene\s+(?:su\s+)?(?:validez|vigencia)\s+por|tiene\s+(?:una\s+)?(?:validez|vigencia|duracion)\s+de)\s+(?:solo\s+|solamente\s+)?(?<num>${NUMERO})\s*${UNIDAD}${TIPO_DIAS}`,
    alta: false,
  },
];

const PATRON_FECHA_VALIDEZ = String.raw`(?<![a-z])(?:valid[ao]s?|vigentes?|validez|vigencia|vence|vencimiento)(?:\s+de\s+(?:la\s+)?(?:oferta|cotizacion|propuesta|presupuesto))?\s*[:=-]?\s*(?:hasta\s+(?:el\s+(?:dia\s+)?)?|al\s+|el\s+)?${FECHA}`;

function leerValidez(plegado: string, contexto: ContextoLectura): Crudo[] {
  const desde = contexto.recibidoEl ?? contexto.hoy;
  const encontrados: Crudo[] = [];
  for (const { patron, alta } of PATRONES_VALIDEZ) {
    for (const hallazgo of coincidencias(patron, plegado)) {
      const dicha = clausula(plegado, hallazgo.inicio);
      const conOferta = PALABRA_OFERTA.test(dicha);
      if (!conOferta && OTRA_COSA.test(dicha)) continue;
      const cantidad = leerNumero(hallazgo.grupos.num ?? '');
      const unidad = hallazgo.grupos.unidad ?? '';
      if (cantidad === null || cantidad <= 0) continue;
      const porUnidad = unidad.startsWith('semana') ? 7 : unidad.startsWith('mes') ? 30 : 1;
      const dias = cantidad * porUnidad;
      if (!Number.isInteger(dias) || dias > 365) continue;
      const habiles = porUnidad === 1 && /habiles|laborales|laborables/.test(hallazgo.grupos.tipo ?? '');
      const valor = completarValidez({ dias, habiles, fecha: null }, contexto);
      const extra = porUnidad === 30 ? ['Un mes se cuenta como 30 días.'] : [];
      encontrados.push({
        tipo: 'validez',
        valor,
        inicio: hallazgo.inicio,
        fin: hallazgo.fin,
        confianza: alta || conOferta ? 'alta' : 'media',
        avisos: avisosValidez(valor, extra),
      });
    }
  }
  for (const hallazgo of coincidencias(PATRON_FECHA_VALIDEZ, plegado)) {
    const dicha = clausula(plegado, hallazgo.inicio);
    if (!PALABRA_OFERTA.test(dicha) && OTRA_COSA.test(dicha)) continue;
    const fecha = leerFecha(hallazgo.grupos.fecha ?? '', desde);
    if (fecha === null) continue;
    const valor: ValorValidez = completarValidez({ dias: null, habiles: false, fecha }, contexto);
    encontrados.push({ tipo: 'validez', valor, inicio: hallazgo.inicio, fin: hallazgo.fin, confianza: 'alta', avisos: [] });
  }
  return encontrados;
}

// --- Exchange rate assumed ---

const MONEDA_PATRON = String.raw`(?<mon>dolar(?:es)?(?:\s+(?:americanos?|observado|usd))?|usd|us\$|u\$s|euros?|eur|uf)`;
/** Plausible values in pesos, so «USD 15.000» (an amount) or «UF 3,5» (a price) are not read as a rate. */
const RANGO: Record<Moneda, [number, number]> = { USD: [300, 2500], EUR: [400, 3500], UF: [10000, 80000] };

function monedaDe(palabra: string | undefined): Moneda | null {
  if (!palabra) return null;
  if (palabra.startsWith('euro') || palabra === 'eur') return 'EUR';
  if (palabra === 'uf') return 'UF';
  return 'USD';
}

const PATRONES_CAMBIO = [
  // «dólar a 950», «USD 950», «euro a 1.020», «UF a 39.500»
  String.raw`(?<![a-z0-9])${MONEDA_PATRON}(?![a-z])(?<puente>\s*[:=]\s*|\s+(?:(?:a|en|de|es|al|igual\s+a|valor|a\s+valor|vale|valor\s+de|considerado\s+a|de\s+hoy|hoy|del\s+dia|al\s+dia)\s+)?)\$?\s*(?<num>${NUMERO})(?![\d%])(?!\s*%)`,
  // «el precio considerado es 950 el dólar», «950 pesos por dólar»
  String.raw`(?:(?:el\s+|los\s+)?(?:precios?|valores?)\s+(?:considerad[oa]s?|calculad[oa]s?|cotizad[oa]s?)\s+(?:es\s+|son\s+|a\s+|al\s+|con\s+)?)?\$?\s*(?<num>${NUMERO})\s*(?:pesos\s*)?(?:el|por|x|/|cada|por\s+cada)\s+(?<mon>dolar(?:es)?|usd|euros?|eur)(?![a-z])`,
  // «TC $950», «tipo de cambio considerado 950»
  String.raw`(?<![a-z0-9])(?:tc|t\.c\.?|tipo\s+de\s+cambio)(?:\s+(?:considerado|supuesto|referencial|de\s+referencia|utilizado|usado|base|del\s+dia|de\s+hoy))?\s*(?:es|de|a|en|[:=])?\s*(?:(?<mon>usd|us\$|dolar|euros?|eur)\s*)?\$?\s*(?<num>${NUMERO})(?![\d%])(?!\s*%)`,
];

// «UF del día»: the rate is the one of the day, there is no number to compare
const PATRON_DEL_DIA = String.raw`(?<![a-z0-9])(?:valor\s+)?${MONEDA_PATRON}(?![a-z])\s+(?:del\s+dia|al\s+dia|de\s+hoy|a\s+la\s+fecha(?:\s+de\s+(?:pago|facturacion|emision|factura))?|vigente)(?!\s*\$?\s*\d)`;

function leerTipoCambio(plegado: string): Crudo[] {
  const encontrados: Crudo[] = [];
  PATRONES_CAMBIO.forEach((patron, indice) => {
    for (const hallazgo of coincidencias(patron, plegado)) {
      let moneda = monedaDe(hallazgo.grupos.mon);
      const dicha = clausula(plegado, hallazgo.inicio);
      if (moneda === null) moneda = /\b(?:euro|euros|eur)\b/.test(dicha) ? 'EUR' : 'USD';
      const valor = leerNumero(hallazgo.grupos.num ?? '');
      if (valor === null || !dentro(valor, ...RANGO[moneda])) continue;
      const nombrada = /^(?:dolar|euro)/.test(hallazgo.grupos.mon ?? '');
      const conPuente = indice === 0 && (hallazgo.grupos.puente ?? '').trim() !== '';
      const alta = indice === 1 || nombrada || conPuente || (indice === 2 && hallazgo.grupos.mon !== undefined);
      encontrados.push({ tipo: 'tipo-cambio', valor: { moneda, valor, delDia: false }, inicio: hallazgo.inicio, fin: hallazgo.fin, confianza: alta ? 'alta' : 'media' });
    }
  });
  for (const hallazgo of coincidencias(PATRON_DEL_DIA, plegado)) {
    const moneda = monedaDe(hallazgo.grupos.mon);
    if (moneda === null) continue;
    encontrados.push({ tipo: 'tipo-cambio', valor: { moneda, valor: null, delDia: true }, inicio: hallazgo.inicio, fin: hallazgo.fin, confianza: 'alta' });
  }
  return encontrados;
}

// --- Price subject to change ---

const PATRONES_VARIACION: { patron: string; motivo: MotivoVariacion }[] = [
  { patron: String.raw`(?<![a-z])(?:pued(?:e|en)|podria|podrian|podra|podran)\s+(?:variar|cambiar|modificarse|sufrir\s+variaciones?|ajustarse|reajustarse|subir)`, motivo: 'variar' },
  { patron: String.raw`(?<![a-z])sujet[oa]s?\s+a\s+(?:la\s+|las\s+)?(?:variacion(?:es)?|cambios?|modificacion(?:es)?|reajustes?|alzas?|fluctuacion(?:es)?)(?:\s+d[eo]l?\s+(?:dolar|tipo\s+de\s+cambio|mercado))?`, motivo: 'variar' },
  { patron: String.raw`(?<![a-z])sujet[oa]s?\s+a\s+(?:disponibilidad(?:\s+de\s+stock)?|stock|confirmacion\s+de\s+stock|existencias)`, motivo: 'stock' },
  { patron: String.raw`(?<![a-z])hasta\s+agotar\s+(?:stock|existencias)`, motivo: 'stock' },
  { patron: String.raw`(?<![a-z])(?:precios?|valores?|montos?|cotizacion|oferta)\s+(?:son\s+|es\s+)?(?:solo\s+|solamente\s+)?referenciales?`, motivo: 'referencial' },
  { patron: String.raw`(?<![a-z])se\s+reajusta(?:n)?\s+(?:segun|de\s+acuerdo\s+(?:a|con)|con|por|conforme\s+a|en\s+funcion\s+d[eo]l?)(?:\s+\S+){0,3}`, motivo: 'reajuste' },
  { patron: String.raw`(?<![a-z])reajustables?(?![a-z])`, motivo: 'reajuste' },
];

function leerVariacion(plegado: string): Crudo[] {
  const encontrados: Crudo[] = [];
  for (const { patron, motivo } of PATRONES_VARIACION) {
    for (const hallazgo of coincidencias(patron, plegado)) {
      if (negadoAntes(plegado, hallazgo.inicio)) continue;
      encontrados.push({ tipo: 'variacion', valor: { motivo }, inicio: hallazgo.inicio, fin: hallazgo.fin, confianza: 'alta' });
    }
  }
  return encontrados;
}

// --- Delivery ---

const RANGO_NUMERO = String.raw`(?<num>${NUMERO})(?:\s*(?:a|-|y)\s*(?<hasta>${NUMERO}))?`;
const UNIDAD_ENTREGA = String.raw`\s*(?<unidad>dias?|semanas?)(?![a-z])${TIPO_DIAS}`;

const PATRONES_ENTREGA: { patron: string; alta: boolean }[] = [
  // «entrega en 20 días», «despacho 2 semanas», «plazo de entrega: 10 días hábiles»
  {
    patron: String.raw`(?<![a-z])(?:plazo\s+de\s+)?(?:entrega|despacho)(?:\s+(?:estimad[oa]|maxim[oa]|inmediata))?\s*(?:es\s+de\s+|es\s+en\s+|en\s+|de\s+|a\s+|dentro\s+de\s+|maximo\s+de\s+|aprox(?:imadamente|\.)?\s+|[:=-]\s*)?(?:unos\s+)?${RANGO_NUMERO}${UNIDAD_ENTREGA}`,
    alta: true,
  },
  // «se despacha en 5 días», «entregamos en 3 días», «disponible en 5 días»
  {
    patron: String.raw`(?<![a-z])(?:entregamos|despachamos|se\s+entrega|se\s+despacha|disponible|disponibilidad)\s+(?:en|dentro\s+de|a\s+los)\s+${RANGO_NUMERO}${UNIDAD_ENTREGA}`,
    alta: true,
  },
  // «15 días de despacho», «2 semanas de plazo de entrega»
  {
    patron: String.raw`(?<![a-z0-9.,])${RANGO_NUMERO}${UNIDAD_ENTREGA}\s+(?:de|para)\s+(?:plazo\s+de\s+)?(?:entrega|despacho)`,
    alta: false,
  },
];

function leerEntrega(plegado: string): Crudo[] {
  const encontrados: Crudo[] = [];
  for (const { patron, alta } of PATRONES_ENTREGA) {
    for (const hallazgo of coincidencias(patron, plegado)) {
      const minimo = leerNumero(hallazgo.grupos.num ?? '');
      const maximo = hallazgo.grupos.hasta ? leerNumero(hallazgo.grupos.hasta) : null;
      const cantidad = maximo !== null && minimo !== null && maximo >= minimo ? maximo : minimo;
      if (cantidad === null || cantidad <= 0) continue;
      const semanas = (hallazgo.grupos.unidad ?? '').startsWith('semana');
      const habiles = /habiles|laborales|laborables/.test(hallazgo.grupos.tipo ?? '');
      const dias = semanas ? cantidad * (habiles ? 5 : 7) : cantidad;
      if (!Number.isInteger(dias) || dias > 365) continue;
      const valor: ValorEntrega = { dias, habiles };
      encontrados.push({ tipo: 'entrega', valor, inicio: hallazgo.inicio, fin: hallazgo.fin, confianza: alta ? 'alta' : 'media', avisos: avisosEntrega(valor) });
    }
  }
  return encontrados;
}

// --- Payment and advance ---

const PORCENTAJE = String.raw`(?<num>${NUMERO})\s*(?:%|por\s+ciento)`;

type PatronPago = { patron: string; forma: FormaPago; alta: boolean };

const PATRONES_PAGO: PatronPago[] = [
  // «50 % anticipo», «50% de anticipo»
  { patron: String.raw`(?<![a-z0-9])${PORCENTAJE}\s*(?:de\s+|como\s+)?(?:anticipo|adelanto|abono|pie)(?![a-z])`, forma: 'anticipo', alta: true },
  // «anticipo del 50 %», «anticipo: 30%»
  { patron: String.raw`(?<![a-z])(?:anticipo|adelanto|abono|pie)\s*(?:de|del|:|=|de\s+un|del\s+orden\s+de)?\s*(?:un\s+)?${PORCENTAJE}`, forma: 'anticipo', alta: true },
  // «50 % al confirmar el pedido»
  { patron: String.raw`(?<![a-z0-9])${PORCENTAJE}\s*(?:al|con\s+la|a\s+la|contra)\s+(?:orden|ordenar|confirmar|confirmacion|pedido|compra|inicio|firma|adjudicacion)`, forma: 'anticipo', alta: false },
  // «pago a 30 días», «forma de pago: 30 días fecha factura», «crédito a 60 días», «saldo a 30 días»
  {
    patron: String.raw`(?<![a-z])(?:pago|forma\s+de\s+pago|condiciones?\s+de\s+pago|credito|saldo)\s*(?:es\s+|sera\s+)?(?:a|:|=|en|con|de|diferido\s+a)?\s*(?:credito\s+(?:a\s+|de\s+)?)?(?<num>${NUMERO})\s*dias?(?![a-z])(?:\s+(?:fecha\s+(?:de\s+)?(?:factura|emision)|corridos|netos|desde\s+(?:la\s+)?factura))?`,
    forma: 'plazo',
    alta: true,
  },
  // «al contado», «pago contado», «forma de pago: contado»
  { patron: String.raw`(?<![a-z])(?:al\s+contado|pago\s+(?:al\s+)?contado|(?:forma\s+de\s+pago|pago|cancelacion)\s*[:=-]\s*contado|contado\s+(?:contra\s+entrega|efectivo|transferencia))(?![a-z])`, forma: 'contado', alta: true },
  { patron: String.raw`(?<=(?:^|[.;\n,])\s*)contado(?=\s*(?:$|[.;\n,]))`, forma: 'contado', alta: false },
  // «pago contra entrega»
  { patron: String.raw`(?<![a-z])pago\s+(?:a\s+|con\s+)?contra\s+entrega`, forma: 'contra-entrega', alta: true },
];

function leerPago(plegado: string): Crudo[] {
  const encontrados: Crudo[] = [];
  for (const { patron, forma, alta } of PATRONES_PAGO) {
    for (const hallazgo of coincidencias(patron, plegado)) {
      const numero = hallazgo.grupos.num !== undefined ? leerNumero(hallazgo.grupos.num) : null;
      if (forma === 'anticipo' && (numero === null || !dentro(numero, 1, 100))) continue;
      if (forma === 'plazo' && (numero === null || !dentro(numero, 1, 365))) continue;
      encontrados.push({
        tipo: 'pago',
        valor: { forma, porcentaje: forma === 'anticipo' ? numero : null, dias: forma === 'plazo' ? numero : null },
        inicio: hallazgo.inicio,
        fin: hallazgo.fin,
        confianza: alta ? 'alta' : 'media',
      });
    }
  }
  return encontrados;
}

// --- IVA ---

const BASE_PRECIOS = String.raw`(?:valores?|precios?|montos?|tarifas?|totales?|cotizacion|oferta|presupuesto)`;

const PATRONES_IVA_NETO = [
  String.raw`(?<![a-z])${BASE_PRECIOS}\s+(?:son\s+|es\s+|estan\s+)?(?:todos\s+)?(?:valores\s+)?netos?(?![a-z])`,
  String.raw`(?<![a-z])iva\s+no\s+incluid[oa](?![a-z])`,
  String.raw`(?<![a-z])no\s+(?:incluye|incluyen|incluido|incluida|considera|consideran|contempla|contemplan)\s+(?:el\s+)?iva(?![a-z])`,
  String.raw`(?<![a-z])(?:excluye|excluyen)\s+(?:el\s+)?iva(?![a-z])`,
  String.raw`(?<![a-z])sin\s+iva(?![a-z])`,
  String.raw`(?<![a-z])(?:mas|\+)\s*(?:el\s+)?iva(?![a-z])`,
  String.raw`(?<![a-z])neto\s+(?:mas|\+)\s*iva(?![a-z])`,
  String.raw`(?<![a-z])iva\s+(?:aparte|adicional|por\s+separado)(?![a-z])`,
];

const PATRONES_IVA_INCLUIDO = [
  String.raw`(?<![a-z])iva\s+incluid[oa](?![a-z])`,
  String.raw`(?<![a-z])(?:incluye|incluyen)\s+(?:el\s+)?iva(?![a-z])`,
  String.raw`(?<![a-z])${BASE_PRECIOS}\s+(?:son\s+|es\s+)?(?:finales\s+)?(?:con\s+iva|brutos?)(?![a-z])`,
  String.raw`(?<![a-z])con\s+iva(?:\s+incluid[oa])?(?![a-z])`,
  String.raw`(?<![a-z])impuestos?\s+incluidos?(?![a-z])`,
];

function leerIva(plegado: string): Crudo[] {
  const netos: Crudo[] = [];
  for (const patron of PATRONES_IVA_NETO) {
    for (const hallazgo of coincidencias(patron, plegado)) {
      netos.push({ tipo: 'iva', valor: { incluido: false }, inicio: hallazgo.inicio, fin: hallazgo.fin, confianza: 'alta' });
    }
  }
  const incluidos: Crudo[] = [];
  for (const patron of PATRONES_IVA_INCLUIDO) {
    for (const hallazgo of coincidencias(patron, plegado)) {
      // «no incluye IVA» contains «incluye IVA»: whoever denies it wins.
      if (netos.some((neto) => hallazgo.inicio < neto.fin && neto.inicio < hallazgo.fin)) continue;
      if (negadoAntes(plegado, hallazgo.inicio)) continue;
      incluidos.push({ tipo: 'iva', valor: { incluido: true }, inicio: hallazgo.inicio, fin: hallazgo.fin, confianza: 'alta' });
    }
  }
  return [...netos, ...incluidos];
}

// --- Exclusions ---

const OBJETO_EXCLUIDO = String.raw`(?<resto>[^.;\n]{2,80})`;
const PATRONES_EXCLUSION = [
  String.raw`(?<![a-z])no\s+(?:incluye|incluyen|considera|consideran|contempla|contemplan|cubre|cubren)\s+(?:el\s+|la\s+|los\s+|las\s+)?${OBJETO_EXCLUIDO}`,
  String.raw`(?<![a-z])(?:excluye|excluyen|excluyendo)\s+(?:el\s+|la\s+|los\s+|las\s+)?${OBJETO_EXCLUIDO}`,
  String.raw`(?<![a-z])(?:excluid[oa]s?)\s*[:=-]?\s*${OBJETO_EXCLUIDO}`,
  String.raw`(?<![a-z])sin\s+(?<resto>flete|instalacion|despacho|montaje|descarga|transporte|traslado|colocacion)(?![a-z])`,
  String.raw`(?<![a-z])(?<resto>flete|instalacion|despacho|montaje|descarga|transporte|traslado)\s+(?:no\s+incluid[oa]s?|por\s+cuenta\s+(?:del|de\s+la)\s+(?:cliente|mandante|comprador)|aparte|adicional)(?![a-z])`,
];

function leerExclusiones(plegado: string, texto: string): Crudo[] {
  const encontrados: Crudo[] = [];
  for (const patron of PATRONES_EXCLUSION) {
    for (const hallazgo of coincidencias(patron, plegado)) {
      const resto = hallazgo.grupos.resto ?? '';
      // Where the list of what is not included starts in the text, to cut it with the original words.
      const desdeResto = plegado.indexOf(resto, hallazgo.inicio);
      const piezas = partirLista(plegado.slice(desdeResto, desdeResto + resto.length), desdeResto);
      const conceptos = piezas
        .map(([inicio, fin]) => texto.slice(inicio, fin).trim().replace(/[\s,;:.]+$/, ''))
        .filter((concepto) => concepto.length > 1 && !/^(?:el\s+)?(?:iva|impuestos?)$/i.test(concepto))
        .slice(0, 6);
      if (conceptos.length === 0) continue;
      // The «sin flete» and «flete aparte» forms end where the word does; the others where the list ends.
      encontrados.push({ tipo: 'exclusion', valor: { conceptos }, inicio: hallazgo.inicio, fin: hallazgo.fin, confianza: 'alta' });
    }
  }
  return encontrados;
}

/** Cuts «flete, instalación ni descarga» into its parts, as positions of the whole text. */
function partirLista(plegado: string, desde: number): [number, number][] {
  const separador = /\s*,\s*|\s+ni\s+|\s+y\s+|\s+o\s+/g;
  const partes: [number, number][] = [];
  let inicio = 0;
  for (let m = separador.exec(plegado); m !== null; m = separador.exec(plegado)) {
    if (m.index > inicio) partes.push([desde + inicio, desde + m.index]);
    inicio = m.index + m[0].length;
  }
  if (inicio < plegado.length) partes.push([desde + inicio, desde + plegado.length]);
  return partes;
}

// --- Putting it together ---

const claveDe = (tipo: string, fragmentoPlegado: string) => `${tipo}:${fragmentoPlegado.replace(/\s+/g, ' ').trim()}`;

/** Same type and overlapping: the first one (or the longer one when they start together) stays. The same value said twice is one condition. */
function resolver(crudos: Crudo[], texto: string, plegado: string): Condicion[] {
  const ordenados = [...crudos].sort((a, b) => a.inicio - b.inicio || b.fin - a.fin);
  const guardados: Crudo[] = [];
  for (const crudo of ordenados) {
    const choca = guardados.some((previo) => previo.tipo === crudo.tipo && crudo.inicio < previo.fin && previo.inicio < crudo.fin);
    if (choca) continue;
    const repetido = guardados.some((previo) => previo.tipo === crudo.tipo && igualValor(previo, crudo));
    if (repetido) continue;
    guardados.push(crudo);
  }
  return guardados.map((crudo): Condicion => {
    const fragmento = texto.slice(crudo.inicio, crudo.fin);
    const { inicio, fin, confianza, avisos } = crudo;
    const comun = {
      id: `${crudo.tipo}:${inicio}`,
      clave: claveDe(crudo.tipo, plegado.slice(inicio, fin)),
      fragmento,
      inicio,
      fin,
      confianza,
      etiqueta: etiquetaDe(crudo),
      avisos: avisos ?? [],
    };
    return { ...comun, tipo: crudo.tipo, valor: crudo.valor } as Condicion;
  });
}

function igualValor(a: Crudo, b: Crudo): boolean {
  return JSON.stringify(a.valor) === JSON.stringify(b.valor);
}
