import type { Day } from '../dates';

/** The kinds of condition the reader knows. */
export type TipoCondicion = 'validez' | 'tipo-cambio' | 'variacion' | 'entrega' | 'pago' | 'iva' | 'exclusion';

export const TIPOS: readonly TipoCondicion[] = ['validez', 'tipo-cambio', 'variacion', 'entrega', 'pago', 'iva', 'exclusion'];

export const TIPO_LABEL: Record<TipoCondicion, string> = {
  validez: 'Validez',
  'tipo-cambio': 'Tipo de cambio',
  variacion: 'Variación',
  entrega: 'Entrega',
  pago: 'Pago',
  iva: 'IVA',
  exclusion: 'Exclusión',
};

export type Moneda = 'USD' | 'EUR' | 'UF';

export const MONEDAS: readonly Moneda[] = ['USD', 'EUR', 'UF'];

export const MONEDA_LABEL: Record<Moneda, string> = { USD: 'Dólar', EUR: 'Euro', UF: 'UF' };

/** `alta`: the phrase says it without doubt. `media`: it reads like it, but the words around could mean something else. */
export type Confianza = 'alta' | 'media';

export type ValorValidez = {
  /** Days the offer lasts, when it was written as a length. `null` when it was written as a date. */
  dias: number | null;
  /** Business days (Monday to Friday, no holidays) instead of calendar days. */
  habiles: boolean;
  /** The last day, when it was written as a date. */
  fecha: Day | null;
  /** The last day the offer is valid: `fecha`, or the reception day (or today) plus `dias`. */
  vence: Day | null;
  /** The reception day was missing, so it was counted from today. */
  desdeHoy: boolean;
};

export type ValorTipoCambio = {
  moneda: Moneda;
  /** Pesos per unit of `moneda`. `null` when the quote says «del día» and gives no number. */
  valor: number | null;
  delDia: boolean;
};

export type MotivoVariacion = 'variar' | 'referencial' | 'reajuste' | 'stock';

export type ValorVariacion = { motivo: MotivoVariacion };

export type ValorEntrega = {
  /** Calendar or business days: weeks are already multiplied by 7 (5 for business days). */
  dias: number;
  habiles: boolean;
};

export type FormaPago = 'anticipo' | 'plazo' | 'contado' | 'contra-entrega';

export type ValorPago = { forma: FormaPago; porcentaje: number | null; dias: number | null };

export type ValorIva = { incluido: boolean };

export type ValorExclusion = { conceptos: string[] };

type Base = {
  /** Unique inside one text: type and position. */
  id: string;
  /** Stable while the sentence stays the same, even if the text around it changes: the key of the person's corrections. */
  clave: string;
  /** The exact piece of the text it came from: `texto.slice(inicio, fin) === fragmento`. */
  fragmento: string;
  inicio: number;
  fin: number;
  confianza: Confianza;
  /** Short readable form: «Dólar a $950». */
  etiqueta: string;
  /** What the person should know about how it was read (counted from today, holidays not considered). */
  avisos: string[];
  /** The person changed the value that was read. */
  corregida?: boolean;
};

export type Condicion = Base &
  (
    | { tipo: 'validez'; valor: ValorValidez }
    | { tipo: 'tipo-cambio'; valor: ValorTipoCambio }
    | { tipo: 'variacion'; valor: ValorVariacion }
    | { tipo: 'entrega'; valor: ValorEntrega }
    | { tipo: 'pago'; valor: ValorPago }
    | { tipo: 'iva'; valor: ValorIva }
    | { tipo: 'exclusion'; valor: ValorExclusion }
  );

export type CondicionDe<T extends TipoCondicion> = Extract<Condicion, { tipo: T }>;

/** What the reader needs besides the text. */
export type ContextoLectura = {
  hoy: Day;
  /** The day the quote arrived: the validity is counted from here. `null` when it is not known. */
  recibidoEl: Day | null;
};

/** What the person changed of a condition that was read. `ignorar` is «No es una condición». */
export type Correccion = {
  ignorar?: boolean;
  /** A number: days, percentage or the value of the rate, depending on the type. */
  numero?: number;
  /** A date, for a validity written as a date. */
  fecha?: Day;
  /** For the IVA: `true` when prices include it. */
  incluido?: boolean;
};

/** The corrections of one invitee, by `Condicion.clave`. */
export type CorreccionesDe = Readonly<Record<string, Correccion>>;

/** All the corrections of a request, by invitee id. */
export type Correcciones = Readonly<Record<string, CorreccionesDe>>;

/** The type and the value of a condition, without the rest: what is needed to write its tag. */
export type TipoYValor = { [T in TipoCondicion]: { tipo: T; valor: CondicionDe<T>['valor'] } }[TipoCondicion];
