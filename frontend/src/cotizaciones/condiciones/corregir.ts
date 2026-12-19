import { avisosEntrega, avisosValidez, completarValidez, etiquetaDe } from './describir';
import { leerCondiciones } from './leer';
import type { Condicion, ContextoLectura, Correccion, CorreccionesDe, ValorPago } from './types';

const esNumero = (valor: unknown): valor is number => typeof valor === 'number' && Number.isFinite(valor) && valor > 0;

/** One condition with the value the person wrote instead of the one that was read. Without a correction that applies to its type, the same one. */
function corregirUna(condicion: Condicion, correccion: Correccion, contexto: ContextoLectura): Condicion {
  switch (condicion.tipo) {
    case 'validez': {
      if (correccion.fecha !== undefined) {
        const valor = completarValidez({ dias: null, habiles: false, fecha: correccion.fecha }, contexto);
        const nueva = { ...condicion, valor, avisos: [], corregida: true };
        return { ...nueva, etiqueta: etiquetaDe(nueva) };
      }
      if (esNumero(correccion.numero)) {
        const valor = completarValidez({ dias: Math.round(correccion.numero), habiles: condicion.valor.habiles, fecha: null }, contexto);
        const nueva = { ...condicion, valor, avisos: avisosValidez(valor), corregida: true };
        return { ...nueva, etiqueta: etiquetaDe(nueva) };
      }
      return condicion;
    }
    case 'tipo-cambio': {
      if (!esNumero(correccion.numero)) return condicion;
      const nueva = { ...condicion, valor: { ...condicion.valor, valor: correccion.numero, delDia: false }, corregida: true };
      return { ...nueva, etiqueta: etiquetaDe(nueva) };
    }
    case 'entrega': {
      if (!esNumero(correccion.numero)) return condicion;
      const valor = { ...condicion.valor, dias: Math.round(correccion.numero) };
      const nueva = { ...condicion, valor, avisos: avisosEntrega(valor), corregida: true };
      return { ...nueva, etiqueta: etiquetaDe(nueva) };
    }
    case 'pago': {
      if (!esNumero(correccion.numero)) return condicion;
      let valor: ValorPago | null = null;
      if (condicion.valor.forma === 'anticipo') valor = { ...condicion.valor, porcentaje: Math.min(100, correccion.numero) };
      if (condicion.valor.forma === 'plazo') valor = { ...condicion.valor, dias: Math.round(correccion.numero) };
      if (valor === null) return condicion;
      const nueva = { ...condicion, valor, corregida: true };
      return { ...nueva, etiqueta: etiquetaDe(nueva) };
    }
    case 'iva': {
      if (correccion.incluido === undefined) return condicion;
      const nueva = { ...condicion, valor: { incluido: correccion.incluido }, corregida: true };
      return { ...nueva, etiqueta: etiquetaDe(nueva) };
    }
    default:
      return condicion;
  }
}

/** The conditions after what the person decided: the ones marked «No es una condición» go away and the corrected values replace the read ones. */
export function aplicarCorrecciones(condiciones: readonly Condicion[], correcciones: CorreccionesDe | undefined, contexto: ContextoLectura): Condicion[] {
  if (!correcciones) return [...condiciones];
  const resultado: Condicion[] = [];
  for (const condicion of condiciones) {
    const correccion = correcciones[condicion.clave];
    if (!correccion) resultado.push(condicion);
    else if (!correccion.ignorar) resultado.push(corregirUna(condicion, correccion, contexto));
  }
  return resultado;
}

/** What the notes say once read and corrected. The one every screen and every alert uses. */
export function condicionesDe(notas: string, contexto: ContextoLectura, correcciones?: CorreccionesDe): Condicion[] {
  return aplicarCorrecciones(leerCondiciones(notas, contexto), correcciones, contexto);
}
