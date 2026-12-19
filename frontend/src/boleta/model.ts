import { addDays, diffDays, type Day } from '../gestion/dates';
import type { Boleta, BoletaTipo, Documento, Extension, GestionState } from '../gestion/types';
import { BOLETA_TIPO_LABEL } from '../gestion/types';

// The boletas de garantía live inside the state of Gestión (`state.boletas`). Everything here is pure: it reads a
// boleta, or returns a new state, and never touches the browser.

/** A short id that does not repeat inside one project. */
export function newBoletaId(prefix: 'boleta' | 'extension' | 'documento'): string {
  return `${prefix}:${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}

export const emptyBoleta = (tipo: BoletaTipo = 'seriedad'): Omit<Boleta, 'id'> => ({
  tipo,
  banco: '',
  numero: '',
  beneficiario: '',
  monto: null,
  moneda: 'CLP',
  estado: 'por-pedir',
  vigenciaExigida: null,
  vigenciaMinima: null,
  emision: null,
  duracion: null,
  vencimiento: null,
  extensiones: [],
  documentos: [],
});

/** «Boleta de seriedad de la oferta N° 123 (Banco Estado)», with only what is known. */
export function nombreBoleta(boleta: Pick<Boleta, 'tipo' | 'numero' | 'banco'>): string {
  const base = `Boleta de ${BOLETA_TIPO_LABEL[boleta.tipo].toLowerCase()}`;
  const numero = boleta.numero.trim() === '' ? '' : ` N° ${boleta.numero.trim()}`;
  const banco = boleta.banco.trim() === '' ? '' : ` (${boleta.banco.trim()})`;
  return `${base}${numero}${banco}`;
}

/** The expiry the bank wrote: the day, or the emisión plus the duration in days. `null` while neither is known. */
export function vencimientoOriginal(boleta: Boleta): Day | null {
  if (boleta.vencimiento !== null) return boleta.vencimiento;
  return boleta.emision !== null && boleta.duracion !== null ? addDays(boleta.emision, boleta.duracion) : null;
}

/** Extensions that the bank approved and that name a new expiry. */
export function extensionesAprobadas(boleta: Boleta): (Extension & { nuevoVencimiento: Day })[] {
  return boleta.extensiones.filter((item): item is Extension & { nuevoVencimiento: Day } => item.estado === 'aprobada' && item.nuevoVencimiento !== null);
}

/** The last day the boleta is valid: the original expiry, or the latest one of an approved extension if it goes further. */
export function vencimientoEfectivo(boleta: Boleta): Day | null {
  const days = [vencimientoOriginal(boleta), ...extensionesAprobadas(boleta).map((item) => item.nuevoVencimiento)].filter((day): day is Day => day !== null);
  return days.length === 0 ? null : days.reduce((latest, day) => (day > latest ? day : latest));
}

/** The minimum validity the bases ask: the day written, or the `vigenciaExigida` days after the cierre. */
export function vigenciaMinima(boleta: Boleta, cierre: Day | null): Day | null {
  if (boleta.vigenciaMinima !== null) return boleta.vigenciaMinima;
  return cierre !== null && boleta.vigenciaExigida !== null ? addDays(cierre, boleta.vigenciaExigida) : null;
}

/** What the boleta leaves of validity against what the bases ask. */
export type Vigencia = {
  vence: Day;
  minima: Day;
  /** Days that the expiry is after the minimum validity; negative when it falls short. */
  holgura: number;
  cumple: boolean;
};

/** `null` while the expiry or the minimum validity is not known. */
export function vigencia(boleta: Boleta, cierre: Day | null): Vigencia | null {
  const vence = vencimientoEfectivo(boleta);
  const minima = vigenciaMinima(boleta, cierre);
  if (vence === null || minima === null) return null;
  const holgura = diffDays(minima, vence);
  return { vence, minima, holgura, cumple: holgura >= 0 };
}

/** A boleta that is out of play: given back, nothing is asked of it. */
export const estaCerrada = (boleta: Boleta): boolean => boleta.estado === 'devuelta';

/** Extensions asked to the bank and not answered yet. */
export const extensionesPendientes = (boleta: Boleta): Extension[] => boleta.extensiones.filter((item) => item.estado === 'solicitada');

/** Whether a «carta de extensión» is recorded for the extension. */
export const tieneDocumento = (boleta: Boleta, extensionId: string): boolean =>
  boleta.documentos.some((documento) => documento.tipo === 'extension' && documento.extensionId === extensionId);

/** The first boleta of seriedad: the one the key dates and the timeline talk about. */
export const boletaSeriedad = (boletas: readonly Boleta[]): Boleta | null => boletas.find((boleta) => boleta.tipo === 'seriedad') ?? null;

/** Where the boleta of the offer is, in order: por pedir, solicitada, emitida, entregada, devuelta. 0 to 1. */
export function avanceBoleta(boleta: Boleta): number {
  return { 'por-pedir': 0, solicitada: 1 / 3, emitida: 2 / 3, entregada: 1, devuelta: 1 }[boleta.estado];
}

/** The earliest expiry of the boletas that are still in play. `null` when none is known. */
export function proximoVencimiento(boletas: readonly Boleta[]): Day | null {
  const days = boletas.filter((boleta) => !estaCerrada(boleta) && boleta.estado !== 'por-pedir').map(vencimientoEfectivo).filter((day): day is Day => day !== null);
  return days.length === 0 ? null : days.reduce((first, day) => (day < first ? day : first));
}

// ── Changes to the state. A change that finds nothing returns the same state. ─────────────────────────────────

function mapBoleta(state: GestionState, id: string, change: (boleta: Boleta) => Boleta): GestionState {
  let touched = false;
  const boletas = state.boletas.map((boleta) => {
    if (boleta.id !== id) return boleta;
    touched = true;
    return change(boleta);
  });
  return touched ? { ...state, boletas } : state;
}

export type BoletaValues = Omit<Boleta, 'id' | 'extensiones' | 'documentos'>;

export function addBoleta(state: GestionState, boleta: Boleta): GestionState {
  return { ...state, boletas: [...state.boletas, boleta] };
}

export function updateBoleta(state: GestionState, id: string, patch: Partial<Omit<Boleta, 'id'>>): GestionState {
  return mapBoleta(state, id, (boleta) => ({ ...boleta, ...patch }));
}

export function removeBoleta(state: GestionState, id: string): GestionState {
  const boletas = state.boletas.filter((boleta) => boleta.id !== id);
  return boletas.length === state.boletas.length ? state : { ...state, boletas };
}

export type ExtensionValues = Omit<Extension, 'id'>;

export function addExtension(state: GestionState, boletaId: string, extension: Extension): GestionState {
  return mapBoleta(state, boletaId, (boleta) => ({ ...boleta, extensiones: [...boleta.extensiones, extension] }));
}

export function updateExtension(state: GestionState, boletaId: string, id: string, patch: Partial<ExtensionValues>): GestionState {
  return mapBoleta(state, boletaId, (boleta) => ({ ...boleta, extensiones: boleta.extensiones.map((item) => (item.id === id ? { ...item, ...patch } : item)) }));
}

/** Removing an extension also removes the letters recorded for it: they would point at nothing. */
export function removeExtension(state: GestionState, boletaId: string, id: string): GestionState {
  return mapBoleta(state, boletaId, (boleta) => ({
    ...boleta,
    extensiones: boleta.extensiones.filter((item) => item.id !== id),
    documentos: boleta.documentos.filter((documento) => documento.extensionId !== id),
  }));
}

export type DocumentoValues = Omit<Documento, 'id'>;

export function addDocumento(state: GestionState, boletaId: string, documento: Documento): GestionState {
  return mapBoleta(state, boletaId, (boleta) => ({ ...boleta, documentos: [...boleta.documentos, documento] }));
}

export function removeDocumento(state: GestionState, boletaId: string, id: string): GestionState {
  return mapBoleta(state, boletaId, (boleta) => ({ ...boleta, documentos: boleta.documentos.filter((documento) => documento.id !== id) }));
}
