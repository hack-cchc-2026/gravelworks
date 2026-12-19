import { useCallback, useMemo, useSyncExternalStore } from 'react';
import { isDay, type Day } from '../gestion/dates';
import { createKeyedStore, isRecord, parseJson } from '../presupuesto/stores';
import {
  DEFAULT_SUPUESTOS,
  ETAPAS,
  HITO_ESTADOS,
  ORDEN_ESTADOS,
  ORDEN_TIPOS,
  PAGO_ESTADOS,
  RECLAMO_TIPOS,
  UNIDAD_ESTADOS,
  type Cadena,
  type CostoEtapa,
  type EstadoPago,
  type EtapaId,
  type Hito,
  type Multa,
  type OrdenCambio,
  type Reclamo,
  type Supuestos,
  type Unidad,
} from './types';

const text = (value: unknown): string => (typeof value === 'string' ? value : '');
const day = (value: unknown): Day | null => (isDay(value) ? value : null);
const num = (value: unknown, fallback = 0): number => (typeof value === 'number' && Number.isFinite(value) ? value : fallback);
const amount = (value: unknown): number | null => (typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null);
const oneOf = <T extends string>(options: readonly T[], value: unknown, fallback: T): T => (options.includes(value as T) ? (value as T) : fallback);
const list = (value: unknown): Record<string, unknown>[] => (Array.isArray(value) ? value.filter(isRecord) : []);

function readHito(item: Record<string, unknown>): Hito | null {
  if (typeof item.id !== 'string' || typeof item.titulo !== 'string') return null;
  const real = day(item.real);
  // A milestone met without its day cannot exist: it goes back to «en curso» instead of lying.
  const estado = oneOf(HITO_ESTADOS, item.estado, 'pendiente');
  return {
    id: item.id,
    etapa: oneOf(ETAPAS, item.etapa, 'adjudicacion'),
    titulo: item.titulo,
    responsable: text(item.responsable),
    plan: day(item.plan),
    real,
    estado: estado === 'cumplido' && !real ? 'en-curso' : estado,
    documentos: Array.isArray(item.documentos) ? item.documentos.filter((doc): doc is string => typeof doc === 'string') : [],
  };
}

function readPago(item: Record<string, unknown>): EstadoPago | null {
  const fecha = day(item.fecha);
  if (typeof item.id !== 'string' || !fecha) return null;
  return {
    id: item.id,
    numero: num(item.numero, 1),
    periodo: text(item.periodo).slice(0, 7) || fecha.slice(0, 7),
    fecha,
    avanceFisico: Math.max(0, Math.min(100, num(item.avanceFisico))),
    bruto: Math.max(0, num(item.bruto)),
    estado: oneOf(PAGO_ESTADOS, item.estado, 'borrador'),
    pagadoEl: day(item.pagadoEl),
  };
}

function readOrden(item: Record<string, unknown>): OrdenCambio | null {
  const fecha = day(item.fecha);
  if (typeof item.id !== 'string' || !fecha) return null;
  return {
    id: item.id,
    numero: num(item.numero, 1),
    tipo: oneOf(ORDEN_TIPOS, item.tipo, 'orden-de-cambio'),
    descripcion: text(item.descripcion),
    monto: num(item.monto),
    plazoDias: Math.max(0, num(item.plazoDias)),
    estado: oneOf(ORDEN_ESTADOS, item.estado, 'pendiente'),
    fecha,
  };
}

function readMulta(item: Record<string, unknown>): Multa | null {
  const fecha = day(item.fecha);
  return typeof item.id === 'string' && fecha ? { id: item.id, descripcion: text(item.descripcion), monto: Math.max(0, num(item.monto)), fecha } : null;
}

function readUnidad(item: Record<string, unknown>): Unidad | null {
  if (typeof item.id !== 'string' || text(item.nombre).trim() === '') return null;
  return {
    id: item.id,
    nombre: text(item.nombre),
    m2: Math.max(0, num(item.m2)),
    precioUf: Math.max(0, num(item.precioUf)),
    estado: oneOf(UNIDAD_ESTADOS, item.estado, 'disponible'),
    fechaPromesa: day(item.fechaPromesa),
    fechaEscritura: day(item.fechaEscritura),
    fechaInscripcion: day(item.fechaInscripcion),
    fechaEntrega: day(item.fechaEntrega),
    credito: item.credito === true,
  };
}

function readReclamo(item: Record<string, unknown>): Reclamo | null {
  const fecha = day(item.fecha);
  if (typeof item.id !== 'string' || !fecha) return null;
  return {
    id: item.id,
    unidadId: typeof item.unidadId === 'string' ? item.unidadId : null,
    tipo: oneOf(RECLAMO_TIPOS, item.tipo, 'terminaciones'),
    descripcion: text(item.descripcion),
    fecha,
    cierre: day(item.cierre),
  };
}

function readSupuestos(value: unknown): Supuestos {
  const data = isRecord(value) ? value : {};
  const pct = (raw: unknown, fallback: number) => (typeof raw === 'number' && raw >= 0 && raw <= 100 ? raw : fallback);
  const years = (raw: unknown, fallback: number) => (typeof raw === 'number' && Number.isInteger(raw) && raw >= 1 && raw <= 30 ? raw : fallback);
  const d = DEFAULT_SUPUESTOS;
  return {
    valorUf: typeof data.valorUf === 'number' && data.valorUf > 0 ? data.valorUf : d.valorUf,
    retencionPct: pct(data.retencionPct, d.retencionPct),
    retencionTopePct: pct(data.retencionTopePct, d.retencionTopePct),
    anticipoPct: pct(data.anticipoPct, d.anticipoPct),
    costosMandante: amount(data.costosMandante) ?? d.costosMandante,
    anosEstructura: years(data.anosEstructura, d.anosEstructura),
    anosInstalaciones: years(data.anosInstalaciones, d.anosInstalaciones),
    anosTerminaciones: years(data.anosTerminaciones, d.anosTerminaciones),
  };
}

/** The chain from its saved text. `null` when there is none or it does not look right: there is nothing to show then. */
export function readCadena(raw: string | null): Cadena | null {
  const data = parseJson(raw);
  if (!isRecord(data) || !isRecord(data.adjudicacion)) return null;
  const adj = data.adjudicacion;
  const fecha = day(adj.fecha);
  if (!fecha) return null;
  const costosRaw = isRecord(data.costos) ? data.costos : {};
  const costos = Object.fromEntries(
    ETAPAS.map((etapa): [EtapaId, CostoEtapa] => {
      const item = isRecord(costosRaw[etapa]) ? (costosRaw[etapa] as Record<string, unknown>) : {};
      return [etapa, { presupuestado: amount(item.presupuestado), real: amount(item.real) ?? 0 }];
    }),
  ) as Record<EtapaId, CostoEtapa>;
  const clean = <T,>(items: unknown, read: (item: Record<string, unknown>) => T | null): T[] => list(items).map(read).filter((item): item is T => item !== null);
  return {
    adjudicacion: {
      fecha,
      contratista: text(adj.contratista),
      monto: amount(adj.monto) ?? 0,
      plazoMeses: typeof adj.plazoMeses === 'number' && Number.isInteger(adj.plazoMeses) && adj.plazoMeses >= 1 ? adj.plazoMeses : 12,
      origen: adj.origen === 'estudio' ? 'estudio' : 'manual',
    },
    supuestos: readSupuestos(data.supuestos),
    hitos: clean(data.hitos, readHito),
    costos,
    pagos: clean(data.pagos, readPago),
    ordenes: clean(data.ordenes, readOrden),
    multas: clean(data.multas, readMulta),
    unidades: clean(data.unidades, readUnidad),
    reclamos: clean(data.reclamos, readReclamo),
    recepcionDefinitiva: day(data.recepcionDefinitiva),
  };
}

/** `gw:inmobiliaria`: one saved chain per project, `null` while the project has none. */
export const INMOBILIARIA_PREFIX = 'gw:inmobiliaria';
export const inmobiliariaKey = (projectId: string) => `${INMOBILIARIA_PREFIX}:${projectId}`;

type CadenaStore = ReturnType<typeof createKeyedStore<Cadena | null>>;
let store: CadenaStore | null = null;
const getStore = (): CadenaStore => (store ??= createKeyedStore<Cadena | null>(INMOBILIARIA_PREFIX, readCadena, (cadena) => cadena));

/** For tests: forget the store and its cache. */
export function resetInmobiliariaStore(): void {
  store = null;
}

/** The saved chain of a project, outside a component. */
export const savedCadena = (projectId: string): Cadena | null => getStore().get(projectId);

export type UseCadena = {
  cadena: Cadena | null;
  /** Saves the chain that `change` makes from the current one. Does nothing while there is no chain. */
  update: (change: (cadena: Cadena) => Cadena) => void;
  /** Creates the chain, or replaces it. */
  set: (cadena: Cadena) => void;
  /** Removes the chain of the project. */
  remove: () => void;
};

/** The chain of a project, kept in step with `localStorage`. */
export function useCadena(projectId: string): UseCadena {
  const keyed = getStore();
  const subscribe = useCallback((listener: () => void) => keyed.subscribe(projectId, listener), [keyed, projectId]);
  const cadena = useSyncExternalStore(
    subscribe,
    () => keyed.get(projectId),
    () => null,
  );
  return useMemo(
    () => ({
      cadena,
      update: (change) => {
        const current = keyed.get(projectId);
        if (current) keyed.set(projectId, change(current));
      },
      set: (next) => keyed.set(projectId, next),
      // Saved as null: it reads back as no chain.
      remove: () => keyed.set(projectId, null),
    }),
    [cadena, keyed, projectId],
  );
}
