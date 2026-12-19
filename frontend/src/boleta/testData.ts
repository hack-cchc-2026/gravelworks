import type { Boleta, Documento, Extension } from '../gestion/types';
import { emptyBoleta } from './model';

/** A boleta with nothing filled in, to build the cases of a test from. */
export const boleta = (id: string, extra: Partial<Boleta> = {}): Boleta => ({ id, ...emptyBoleta(), ...extra });

export const extension = (id: string, extra: Partial<Extension> = {}): Extension => ({
  id,
  solicitud: null,
  nuevoVencimiento: null,
  motivo: 'Postergación del cierre por aclaración N°3',
  estado: 'solicitada',
  comision: null,
  ...extra,
});

export const documento = (id: string, extra: Partial<Documento> = {}): Documento => ({ id, nombre: `${id}.pdf`, tipo: 'otro', fecha: null, extensionId: null, ...extra });
