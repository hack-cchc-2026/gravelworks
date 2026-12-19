import { addDays } from '../dates';
import { addBusinessDays, formatFechaCompleta, formatNumero } from './numeros';
import type {
  ContextoLectura,
  Moneda,
  MotivoVariacion,
  ValorEntrega,
  ValorExclusion,
  ValorIva,
  ValorPago,
  ValorTipoCambio,
  ValorValidez,
  TipoYValor,
  ValorVariacion,
} from './types';

const dias = (cantidad: number) => `${formatNumero(cantidad)} ${cantidad === 1 ? 'día' : 'días'}`;

/** The validity of a quote, with its last day counted from the reception (or from today when that day is missing). */
export function completarValidez(base: { dias: number | null; habiles: boolean; fecha: ValorValidez['fecha'] }, contexto: ContextoLectura): ValorValidez {
  if (base.fecha !== null) return { dias: null, habiles: false, fecha: base.fecha, vence: base.fecha, desdeHoy: false };
  if (base.dias === null) return { dias: null, habiles: base.habiles, fecha: null, vence: null, desdeHoy: false };
  const desdeHoy = contexto.recibidoEl === null;
  const desde = contexto.recibidoEl ?? contexto.hoy;
  const vence = base.habiles ? addBusinessDays(desde, base.dias) : addDays(desde, base.dias);
  return { dias: base.dias, habiles: base.habiles, fecha: null, vence, desdeHoy };
}

const MONEDA_NOMBRE: Record<Moneda, string> = { USD: 'Dólar', EUR: 'Euro', UF: 'UF' };

const MOTIVO_ETIQUETA: Record<MotivoVariacion, string> = {
  variar: 'Precio puede variar',
  referencial: 'Precios referenciales',
  reajuste: 'Precio se reajusta',
  stock: 'Sujeto a stock',
};

/** What the precio can do, in the middle of a sentence: «puede variar». */
export const MOTIVO_FRASE: Record<MotivoVariacion, string> = {
  variar: 'puede variar',
  referencial: 'es referencial',
  reajuste: 'se reajusta',
  stock: 'depende del stock',
};

export function etiquetaValidez(valor: ValorValidez): string {
  if (valor.fecha !== null) return `Validez: hasta el ${formatFechaCompleta(valor.fecha)}`;
  if (valor.dias === null) return 'Validez';
  return `Validez: ${dias(valor.dias)} ${valor.habiles ? 'hábiles' : 'corridos'}`;
}

export function etiquetaTipoCambio(valor: ValorTipoCambio): string {
  if (valor.valor === null) return `${MONEDA_NOMBRE[valor.moneda]} del día`;
  return `${MONEDA_NOMBRE[valor.moneda]} a $${formatNumero(valor.valor)}`;
}

export const etiquetaVariacion = (valor: ValorVariacion): string => MOTIVO_ETIQUETA[valor.motivo];

export const etiquetaEntrega = (valor: ValorEntrega): string => `Entrega: ${dias(valor.dias)} ${valor.habiles ? 'hábiles' : 'corridos'}`;

export function etiquetaPago(valor: ValorPago): string {
  if (valor.forma === 'anticipo') return valor.porcentaje === null ? 'Anticipo' : `Anticipo ${formatNumero(valor.porcentaje)} %`;
  if (valor.forma === 'plazo') return valor.dias === null ? 'Pago a plazo' : `Pago a ${dias(valor.dias)}`;
  return valor.forma === 'contado' ? 'Pago al contado' : 'Pago contra entrega';
}

export const etiquetaIva = (valor: ValorIva): string => (valor.incluido ? 'IVA incluido' : 'Valores netos, sin IVA');

export const etiquetaExclusion = (valor: ValorExclusion): string => `No incluye: ${valor.conceptos.join(', ')}`;

/** What the person should know about how a condition was read: counted from today, holidays not considered. */
export function avisosValidez(valor: ValorValidez, extra: readonly string[] = []): string[] {
  const avisos = [...extra];
  if (valor.desdeHoy) avisos.push('Falta la fecha de recepción de la cotización: la validez se cuenta desde hoy.');
  if (valor.habiles) avisos.push('Los días hábiles se cuentan sin sábados ni domingos; los feriados no se consideran.');
  return avisos;
}

export function avisosEntrega(valor: ValorEntrega, extra: readonly string[] = []): string[] {
  const avisos = [...extra];
  if (valor.habiles) avisos.push('Los días hábiles se cuentan sin sábados ni domingos; los feriados no se consideran.');
  return avisos;
}

/** The tag of a condition: its type and its value. */
export function etiquetaDe(condicion: TipoYValor): string {
  switch (condicion.tipo) {
    case 'validez':
      return etiquetaValidez(condicion.valor);
    case 'tipo-cambio':
      return etiquetaTipoCambio(condicion.valor);
    case 'variacion':
      return etiquetaVariacion(condicion.valor);
    case 'entrega':
      return etiquetaEntrega(condicion.valor);
    case 'pago':
      return etiquetaPago(condicion.valor);
    case 'iva':
      return etiquetaIva(condicion.valor);
    case 'exclusion':
      return etiquetaExclusion(condicion.valor);
  }
}
