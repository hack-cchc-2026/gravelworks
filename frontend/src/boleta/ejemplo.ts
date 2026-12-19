import { addDays, type Day } from '../gestion/dates';
import type { Boleta } from '../gestion/types';

/**
 * The boleta of the sample tender (Edificio Las Araucarias): a seriedad de la oferta issued 6 days ago, which expires
 * 5 days before the minimum validity the bases ask (60 days after the cierre) because the cierre was moved by
 * aclaración N°3. The bank was asked for an extension yesterday and has not answered, so the sample shows the warning
 * that the extension would fix. Dates are relative to `today`; the cierre is the one of the sample.
 */
export function ejemploBoleta(today: Day, cierre: Day): Boleta {
  return {
    id: 'ej-boleta-1',
    tipo: 'seriedad',
    banco: 'Banco Estado',
    numero: 'BG-0041872',
    beneficiario: 'Mandante de Edificio Las Araucarias',
    monto: 4_200_000,
    moneda: 'CLP',
    estado: 'emitida',
    vigenciaExigida: 60,
    vigenciaMinima: null,
    emision: addDays(today, -6),
    duracion: null,
    vencimiento: addDays(cierre, 55),
    extensiones: [
      {
        id: 'ej-extension-1',
        solicitud: addDays(today, -1),
        nuevoVencimiento: addDays(cierre, 90),
        motivo: 'Postergación del cierre por aclaración N°3',
        estado: 'solicitada',
        comision: 38_000,
      },
    ],
    documentos: [
      { id: 'ej-doc-1', nombre: 'Carta de solicitud al banco.pdf', tipo: 'solicitud', fecha: addDays(today, -8), extensionId: null },
      { id: 'ej-doc-2', nombre: 'Boleta BG-0041872 escaneada.pdf', tipo: 'boleta', fecha: addDays(today, -6), extensionId: null },
      { id: 'ej-doc-3', nombre: 'Carta de extensión al banco.pdf', tipo: 'extension', fecha: addDays(today, -1), extensionId: 'ej-extension-1' },
    ],
  };
}
