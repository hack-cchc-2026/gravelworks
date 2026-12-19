import { isDay, type Day } from '../gestion/dates';
import {
  BOLETA_ESTADOS,
  BOLETA_TIPOS,
  DOCUMENTO_TIPOS,
  EXTENSION_ESTADOS,
  type Boleta,
  type Documento,
  type Extension,
} from '../gestion/types';

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const text = (value: unknown): string => (typeof value === 'string' ? value : '');
const day = (value: unknown): Day | null => (isDay(value) ? value : null);
const amount = (value: unknown): number | null => (typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null);

function readExtension(value: unknown): Extension | null {
  if (!isRecord(value) || typeof value.id !== 'string') return null;
  return {
    id: value.id,
    solicitud: day(value.solicitud),
    nuevoVencimiento: day(value.nuevoVencimiento),
    motivo: text(value.motivo),
    estado: EXTENSION_ESTADOS.includes(value.estado as Extension['estado']) ? (value.estado as Extension['estado']) : 'solicitada',
    comision: amount(value.comision),
  };
}

function readDocumento(value: unknown): Documento | null {
  if (!isRecord(value) || typeof value.id !== 'string' || text(value.nombre).trim() === '') return null;
  return {
    id: value.id,
    nombre: text(value.nombre),
    tipo: DOCUMENTO_TIPOS.includes(value.tipo as Documento['tipo']) ? (value.tipo as Documento['tipo']) : 'otro',
    fecha: day(value.fecha),
    extensionId: typeof value.extensionId === 'string' ? value.extensionId : null,
  };
}

const list = <T>(value: unknown, read: (item: unknown) => T | null): T[] => (Array.isArray(value) ? value.map(read).filter((item): item is T => item !== null) : []);

function readBoleta(value: unknown): Boleta | null {
  if (!isRecord(value) || typeof value.id !== 'string') return null;
  const extensiones = list(value.extensiones, readExtension);
  const ids = new Set(extensiones.map((item) => item.id));
  return {
    id: value.id,
    tipo: BOLETA_TIPOS.includes(value.tipo as Boleta['tipo']) ? (value.tipo as Boleta['tipo']) : 'seriedad',
    banco: text(value.banco),
    numero: text(value.numero),
    beneficiario: text(value.beneficiario),
    monto: amount(value.monto),
    moneda: value.moneda === 'UF' ? 'UF' : 'CLP',
    estado: BOLETA_ESTADOS.includes(value.estado as Boleta['estado']) ? (value.estado as Boleta['estado']) : 'por-pedir',
    vigenciaExigida: amount(value.vigenciaExigida),
    vigenciaMinima: day(value.vigenciaMinima),
    emision: day(value.emision),
    duracion: amount(value.duracion),
    vencimiento: day(value.vencimiento),
    extensiones,
    // A letter that points at an extension that is gone keeps its record, without the link.
    documentos: list(value.documentos, readDocumento).map((documento) => (documento.extensionId !== null && !ids.has(documento.extensionId) ? { ...documento, extensionId: null } : documento)),
  };
}

/** The id the boleta of the key dates gets when it becomes the first of the list. */
export const BOLETA_MIGRADA_ID = 'boleta:1';

/**
 * The boleta that earlier versions kept in `fechas.boleta` (amount, validity asked, emisión, duration), as the first
 * boleta of the list. `null` when none of its four data was filled in: there is nothing to keep.
 */
export function boletaDeLasFechas(value: unknown): Boleta | null {
  if (!isRecord(value)) return null;
  const monto = amount(value.monto);
  const vigenciaExigida = amount(value.vigenciaExigida);
  const emision = day(value.emision);
  const duracion = amount(value.duracion);
  if (monto === null && vigenciaExigida === null && emision === null && duracion === null) return null;
  return {
    id: BOLETA_MIGRADA_ID,
    tipo: 'seriedad',
    banco: '',
    numero: '',
    beneficiario: '',
    monto,
    moneda: 'CLP',
    // With an emisión the boleta was asked and issued; without it there is nothing to say it was.
    estado: emision === null ? 'por-pedir' : 'emitida',
    vigenciaExigida,
    vigenciaMinima: null,
    emision,
    duracion,
    vencimiento: null,
    extensiones: [],
    documentos: [],
  };
}

/**
 * The boletas of a saved state, cleaned. Without a `boletas` list, the boleta of the old `fechas.boleta` becomes the
 * first one, so nothing saved before is lost.
 */
export function readBoletas(boletas: unknown, fechasBoleta: unknown): Boleta[] {
  if (Array.isArray(boletas)) return list(boletas, readBoleta);
  const migrada = boletaDeLasFechas(fechasBoleta);
  return migrada ? [migrada] : [];
}
