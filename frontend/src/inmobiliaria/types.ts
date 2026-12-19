import type { Day } from '../gestion/dates';

/**
 * The value chain of the mandante (the developer): from the award of the construction contract to the after-sale.
 * Every amount is in Chilean pesos (neto, without IVA) unless the name says UF. The chain is kept per project.
 */
export const ETAPAS = ['adjudicacion', 'inicio', 'construccion', 'comercializacion', 'recepcion', 'escrituracion', 'postventa'] as const;
export type EtapaId = (typeof ETAPAS)[number];

export const ETAPA_LABEL: Record<EtapaId, string> = {
  adjudicacion: 'Adjudicación y contrato',
  inicio: 'Inicio de obra',
  construccion: 'Construcción',
  comercializacion: 'Comercialización',
  recepcion: 'Recepción',
  escrituracion: 'Escrituración y entrega',
  postventa: 'Postventa',
};

/** What the person marks. «Atrasado» is never saved: it is read from the dates. */
export const HITO_ESTADOS = ['pendiente', 'en-curso', 'cumplido'] as const;
export type HitoEstado = (typeof HITO_ESTADOS)[number];

export type Hito = {
  id: string;
  etapa: EtapaId;
  titulo: string;
  responsable: string;
  plan: Day | null;
  /** The day it was met. Always set when `estado` is «cumplido». */
  real: Day | null;
  estado: HitoEstado;
  /** Documents of the milestone: only their names, the file is kept elsewhere. */
  documentos: string[];
};

/** The budget of a stage against what it really cost, in pesos. `null` is a budget not loaded yet. */
export type CostoEtapa = { presupuestado: number | null; real: number };

export const PAGO_ESTADOS = ['borrador', 'aprobado', 'pagado'] as const;
export type PagoEstado = (typeof PAGO_ESTADOS)[number];

/** A monthly estado de pago of the contractor. `bruto` is the work of the period before any discount. */
export type EstadoPago = {
  id: string;
  numero: number;
  /** Month of the work, "aaaa-mm". */
  periodo: string;
  fecha: Day;
  /** Physical progress reported by the ITO up to this estado, 0 to 100. */
  avanceFisico: number;
  bruto: number;
  estado: PagoEstado;
  pagadoEl: Day | null;
};

export const ORDEN_TIPOS = ['orden-de-cambio', 'aumento-de-obra'] as const;
export type OrdenTipo = (typeof ORDEN_TIPOS)[number];
export const ORDEN_TIPO_LABEL: Record<OrdenTipo, string> = { 'orden-de-cambio': 'Orden de cambio', 'aumento-de-obra': 'Aumento de obra' };

export const ORDEN_ESTADOS = ['pendiente', 'aprobada', 'rechazada'] as const;
export type OrdenEstado = (typeof ORDEN_ESTADOS)[number];

export type OrdenCambio = {
  id: string;
  numero: number;
  tipo: OrdenTipo;
  descripcion: string;
  /** Amount added to the contract (negative when the work is reduced). */
  monto: number;
  /** Days added to the term. */
  plazoDias: number;
  estado: OrdenEstado;
  fecha: Day;
};

export type Multa = { id: string; descripcion: string; monto: number; fecha: Day };

export const UNIDAD_ESTADOS = ['disponible', 'promesada', 'escriturada', 'entregada'] as const;
export type UnidadEstado = (typeof UNIDAD_ESTADOS)[number];
export const UNIDAD_ESTADO_LABEL: Record<UnidadEstado, string> = {
  disponible: 'Disponible',
  promesada: 'Promesada',
  escriturada: 'Escriturada',
  entregada: 'Entregada',
};

export type Unidad = {
  id: string;
  nombre: string;
  m2: number;
  precioUf: number;
  estado: UnidadEstado;
  fechaPromesa: Day | null;
  /** Planned or real day of the escritura; the cash only comes in when it has one. */
  fechaEscritura: Day | null;
  /** Day the unit was registered in the name of the buyer (Conservador de Bienes Raíces). */
  fechaInscripcion: Day | null;
  fechaEntrega: Day | null;
  /** The buyer pays the balance with a mortgage: it comes in only after the bank disburses. */
  credito: boolean;
};

export const RECLAMO_TIPOS = ['estructura', 'instalaciones', 'terminaciones'] as const;
export type ReclamoTipo = (typeof RECLAMO_TIPOS)[number];
export const RECLAMO_TIPO_LABEL: Record<ReclamoTipo, string> = {
  estructura: 'Estructura',
  instalaciones: 'Instalaciones',
  terminaciones: 'Terminaciones',
};

export type Reclamo = {
  id: string;
  unidadId: string | null;
  tipo: ReclamoTipo;
  descripcion: string;
  fecha: Day;
  cierre: Day | null;
};

/** What the person can change about the contract and the market. Each one is an assumption until it is confirmed. */
export type Supuestos = {
  /** Pesos per UF. The sales are in UF and the contract in pesos, so every conversion uses this value. */
  valorUf: number;
  /** Withheld from each estado de pago, % of its gross. */
  retencionPct: number;
  /** The retention never goes over this % of the contract. */
  retencionTopePct: number;
  /** Advance paid at the start, % of the contract; it is given back in proportion to the progress. */
  anticipoPct: number;
  /** Cost of the mandante outside the contract (land, design, taxes, sales): pesos. */
  costosMandante: number;
  /** Years of each legal guarantee (art. 18 of the LGUC). */
  anosEstructura: number;
  anosInstalaciones: number;
  anosTerminaciones: number;
};

/** Art. 18 of the Ley General de Urbanismo y Construcciones, as modified by Ley 20.016: 10, 5 and 3 years. */
export const GARANTIA_ANOS = { estructura: 10, instalaciones: 5, terminaciones: 3 } as const;

export const DEFAULT_SUPUESTOS: Supuestos = {
  valorUf: 39_000,
  retencionPct: 5,
  retencionTopePct: 5,
  anticipoPct: 10,
  costosMandante: 0,
  anosEstructura: GARANTIA_ANOS.estructura,
  anosInstalaciones: GARANTIA_ANOS.instalaciones,
  anosTerminaciones: GARANTIA_ANOS.terminaciones,
};

export type Adjudicacion = {
  fecha: Day;
  contratista: string;
  /** The contract without IVA, in pesos. */
  monto: number;
  plazoMeses: number;
  /** Where the amount came from: the offer of the study, or typed. */
  origen: 'estudio' | 'manual';
};

export type Cadena = {
  adjudicacion: Adjudicacion;
  supuestos: Supuestos;
  hitos: Hito[];
  costos: Record<EtapaId, CostoEtapa>;
  pagos: EstadoPago[];
  ordenes: OrdenCambio[];
  multas: Multa[];
  unidades: Unidad[];
  reclamos: Reclamo[];
  /** Day of the recepción municipal definitiva; the legal guarantees count from it. */
  recepcionDefinitiva: Day | null;
};
