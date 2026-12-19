/**
 * Checks the OGUC rules (rules.ts) against what a sheet measured. Pure: no React, no API.
 *
 * Each rule ends in one of four states, and the rule of this file is to claim only what the plan can prove:
 *
 * - `cumple` / `no_cumple`: the data is enough to say it. A datum that bounds the real value from one side proves
 *   only that side. The nominal width of a door partida is never more than its free width of passage, so a nominal
 *   width under the limit is a certain «no cumple», but one over the limit leaves the free width unknown.
 * - `no_verificable`: with the reason, and what to add to the plan to check it.
 * - `no_aplica`: the building is of a kind the article does not reach.
 *
 * Dimensions of a partida are stored in inches (see CLAUDE.md); here they are meters, rounded to the millimeter so
 * that 35.4331 in is 0.900 m and not 0.89999 m.
 */
import type { Condition, Measurement } from '../api/types';
import { DESTINO_LABEL, REGLAS, TEMAS, type Destino, type Regla, type ReglaId, type Tema } from './rules';

export type Estado = 'cumple' | 'no_cumple' | 'no_verificable' | 'no_aplica';

export type Resultado = {
  regla: Regla;
  estado: Estado;
  /** What the plan says, with its unit and the partida it comes from (`null` when nothing was measured). */
  medido: string | null;
  /** What the OGUC asks, with its unit. */
  exigido: string;
  /** Why the state is what it is: the datum used, or the reason it cannot be checked. */
  detalle: string;
  /** One concrete line to fix a `no_cumple`; `null` in the other states. */
  resolver: string | null;
};

export type Resumen = {
  /** Rules of the catalog. */
  total: number;
  /** The ones that reach the building (not `no_aplica`). */
  aplican: number;
  /** `cumplen + noCumplen`: the ones the plan can answer. */
  verificables: number;
  cumplen: number;
  noCumplen: number;
  noVerificables: number;
  noAplican: number;
};

export type Revision = { resultados: Resultado[]; resumen: Resumen };

export type NormaInput = {
  /** `null` while the person has not said what the building is for. */
  destino: Destino | null;
  /** The partidas that have shapes on the sheet under review. */
  conditions: readonly Condition[];
  /** What the backend measured on that sheet. */
  measurements: readonly Measurement[];
};

const M_PER_IN = 0.0254;

/** Inches to meters, rounded to the millimeter. */
export const inchesToMeters = (inches: number): number => Math.round(inches * M_PER_IN * 1000) / 1000;

const positive = (value: number | null | undefined): number | null =>
  value !== null && value !== undefined && Number.isFinite(value) && value > 0 ? value : null;

/** «0,90 m»: comma decimal, two decimals at least, three when the millimeters matter. */
export function formatMeters(meters: number): string {
  const text = meters.toFixed(3).replace(/0$/, '').replace('.', ',');
  return `${text} m`;
}

const formatPercent = (value: number): string => `${String(Math.round(value * 100) / 100).replace('.', ',')} %`;
const formatArea = (value: number): string => `${(Math.round(value * 100) / 100).toFixed(2).replace('.', ',')} m²`;

const plain = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

const named = (conditions: readonly Condition[], pattern: RegExp, kind?: Condition['kind']): Condition[] =>
  conditions.filter((condition) => (kind === undefined || condition.kind === kind) && pattern.test(plain(condition.name)));

/**
 * Spaces and fixtures of a dwelling that no article of this catalog is about: a door «de clóset» or a ramp «salida a
 * balcón» is never the door or ramp of a rule, whatever else its name says.
 */
const NO_ES_DE_LA_REGLA = /closet|bano|ducha|bodega|balcon|terraza|patio|logia|dormitorio|cocina|living|comedor|pieza|habitacion|lavadero|despensa/;

/**
 * The name of a partida says it is of the kind of the rule. One word of a name is a clue, not proof, so it must not be
 * negated («Pasillo sin atención de público») nor sit in a name of a space the rules are not about («Puerta clóset»).
 */
function senala(name: string, pattern: RegExp): boolean {
  const text = plain(name);
  if (NO_ES_DE_LA_REGLA.test(text)) return false;
  const global = new RegExp(pattern.source, 'g');
  for (const match of text.matchAll(global)) {
    // «no» or «sin» up to two words before the term denies it.
    if (!/\b(no|sin)\s+(\w+\s+){0,2}$/.test(text.slice(0, match.index))) return true;
  }
  return false;
}

/** An escape or evacuation route. «Salida» alone is not: it is also «salida a balcón» or «salida subterráneo». */
const ESCAPE = /escape|emergencia|evacuacion|salida (de (la )?)?escalera|salida del edificio/;

const MUROS = /\b(muro|muros|tabique|tabiques)\b/;
/** Walls that do not enclose a room: their height says nothing about a ceiling. */
const NO_ES_MURO_DE_RECINTO = /cierro|cierre|antepecho|contencion|pretil|baranda|medianer|sobrecimiento|fundacion/;
const PASILLOS = /\bpasillos?\b|corredor|galeria/;
/** A corridor of the rule is one named «atención de público» or «atención al público»; «público» alone is not. */
const ATENCION_PUBLICO = /atencion (de|al) publico/;
const ESCALERAS = /\bescaleras?\b/;
const RAMPAS = /rampa/;
const PUERTAS = /puerta/;
const VENTANAS = /ventana/;
const LOSAS = /losa|radier/;

type Veredicto = Omit<Resultado, 'regla'>;

const veredicto = (
  estado: Estado,
  exigido: string,
  detalle: string,
  medido: string | null = null,
  resolver: string | null = null,
): Veredicto => ({
  estado,
  exigido,
  detalle,
  medido,
  resolver,
});

const noVerificable = (exigido: string, motivo: string, medido: string | null = null): Veredicto =>
  veredicto('no_verificable', exigido, motivo, medido);

type Campo = 'alto' | 'ancho' | 'profundidad';

const CAMPO_TEXTO: Record<Campo, { de: string; falta: string }> = {
  alto: { de: 'Alto', falta: 'el alto' },
  ancho: { de: 'Ancho', falta: 'el ancho' },
  profundidad: { de: 'Profundidad', falta: 'la profundidad' },
};

function dimension(condition: Condition, campo: Campo): number | null {
  const inches = campo === 'alto' ? condition.height_in : campo === 'ancho' ? condition.width_in : condition.depth_in;
  const value = positive(inches);
  return value === null ? null : inchesToMeters(value);
}

type Medida = { condition: Condition; valor: number };

/** The partidas with the dimension, and the names of those without it. */
function medidas(partidas: readonly Condition[], campo: Campo): { con: Medida[]; sin: string[] } {
  const con: Medida[] = [];
  const sin: string[] = [];
  for (const condition of partidas) {
    const valor = dimension(condition, campo);
    if (valor === null) sin.push(condition.name);
    else con.push({ condition, valor });
  }
  return { con, sin };
}

const lowerFirst = (text: string): string => text.charAt(0).toLowerCase() + text.slice(1);

const lista = (names: readonly string[]): string => names.map((name) => `«${name}»`).join(', ');

type MedidaOpts = {
  partidas: readonly Condition[];
  /** What is missing from the plan when there is no partida: «una partida de pasillos». */
  falta: string;
  campo: Campo;
  exigido: string;
  /** What the value of the partida is called in the detail: «El alto». */
  que: string;
  /** Why that value does not prove the rule, and what would. */
  motivo: string;
};

/**
 * A rule the plan cannot prove either way: the partida gives a number, but not the thing the article measures (the
 * height of a wall is not floor to ceiling, a corridor width does not know its occupant load). It is shown, never judged.
 */
function soloMedida(opts: MedidaOpts): Veredicto {
  const { partidas, campo, exigido } = opts;
  if (partidas.length === 0) return noVerificable(exigido, `La hoja no tiene ${opts.falta}.`);
  const { con, sin } = medidas(partidas, campo);
  if (con.length === 0) return noVerificable(exigido, `Falta ${CAMPO_TEXTO[campo].falta} de ${lista(sin)}.`);
  const peor = con.reduce((a, b) => (b.valor < a.valor ? b : a));
  const medido = `${formatMeters(peor.valor)} en «${peor.condition.name}»`;
  const otras = con.length > 1 ? ` (la menor de ${con.length} partidas)` : '';
  return noVerificable(exigido, `${opts.que} de «${peor.condition.name}» dice ${formatMeters(peor.valor)}${otras}. ${opts.motivo}`, medido);
}

type PuertaCheck = {
  campo: Campo;
  /** Under it the door fails whatever it is. */
  limite: number;
  nombre: string;
  /** From it the door passes whatever it is: between `limite` and this, it depends on which door it is. */
  cumpleDesde?: number;
};

type PuertasOpts = {
  partidas: readonly Condition[];
  /** Partidas whose name says they are the doors the rule is about (the entrance, the escape, the classroom). */
  especificas: RegExp;
  checks: readonly PuertaCheck[];
  exigido: string;
  /** The article asks for the free width of passage: a nominal size over the limit proves nothing. */
  libre?: boolean;
  /** What the specific doors are called, to say it in the reason. */
  tipo: string;
  /** How a partida has to be named to be the door of the rule: «puerta de escape». */
  nombrada: string;
  /** What to say about a door between `limite` and `cumpleDesde`. */
  intermedio?: (name: string, valor: number, check: PuertaCheck) => string;
  /** Said when every door passes: what the partida is taken to be. */
  nota?: string;
  arreglo: (name: string, check: PuertaCheck) => string;
};

/**
 * Doors. The plan gives the size of the partida, not which door of the building is which, and a nominal size.
 * Under the limit, only a door the name of the partida points out as the one of the rule is a certain «no cumple».
 * Over the limit, the rule is met only when every door of the plan meets it (so the one of the rule does too), and
 * never when the article asks for the free width.
 */
function puertas(opts: PuertasOpts): Veredicto {
  const { partidas, checks, exigido } = opts;
  if (partidas.length === 0) return noVerificable(exigido, 'La hoja no tiene una partida de puertas.');
  const reading = checks.map((check) => ({
    check,
    ...medidas(partidas, check.campo),
  }));
  const incompleto = reading.find((r) => r.con.length === 0);
  if (incompleto) return noVerificable(exigido, `Falta ${CAMPO_TEXTO[incompleto.check.campo].falta} de ${lista(incompleto.sin)}.`);

  const objetivo = partidas.filter((partida) => senala(partida.name, opts.especificas));
  const fallas = reading.flatMap((r) => r.con.filter((m) => m.valor < r.check.limite).map((m) => ({ m, check: r.check })));
  const medido = reading
    .map((r) => {
      const peor = r.con.reduce((a, b) => (b.valor < a.valor ? b : a));
      return `${CAMPO_TEXTO[r.check.campo].de.toLowerCase()} ${formatMeters(peor.valor)}`;
    })
    .join(', ');

  const fallaDirecta = fallas.find(({ m }) => objetivo.includes(m.condition));
  if (fallaDirecta) {
    const { m, check } = fallaDirecta;
    return veredicto(
      'no_cumple',
      exigido,
      `${check.nombre} de «${m.condition.name}»: ${formatMeters(m.valor)}.`,
      `${check.nombre.toLowerCase()} ${formatMeters(m.valor)} en «${m.condition.name}»`,
      opts.arreglo(m.condition.name, check),
    );
  }
  // With doors named as the ones of the rule, the others do not matter; without, every door has to meet it.
  const juzgadas = objetivo.length > 0 ? objetivo : partidas;
  if (objetivo.length === 0 && fallas.length > 0) {
    const { m, check } = fallas[0];
    return noVerificable(
      exigido,
      `La partida «${m.condition.name}» dice ${formatMeters(m.valor)} de ${check.nombre.toLowerCase()} y el plano no dice cuáles son ${opts.tipo}. Si lo es, ${lowerFirst(opts.arreglo(m.condition.name, check))}`,
      medido,
    );
  }
  const intermedia = checks.flatMap((check) =>
    check.cumpleDesde === undefined
      ? []
      : medidas(juzgadas, check.campo)
          .con.filter((m) => m.valor >= check.limite && m.valor < (check.cumpleDesde as number))
          .map((m) => ({ m, check })),
  );
  if (intermedia.length > 0 && opts.intermedio) {
    const { m, check } = intermedia[0];
    return noVerificable(exigido, opts.intermedio(m.condition.name, m.valor, check), medido);
  }
  const sinMedida = checks.flatMap((check) =>
    juzgadas.filter((partida) => dimension(partida, check.campo) === null).map((partida) => partida.name),
  );
  if (sinMedida.length > 0) return noVerificable(exigido, `Falta una medida de ${lista([...new Set(sinMedida)])}.`, medido);
  if (opts.libre) {
    return noVerificable(
      exigido,
      'La partida da el ancho de la hoja, no el ancho libre de paso: confírmalo en el detalle de la puerta o en obra.',
      medido,
    );
  }
  // Every door of the plan meeting the limit is not proof that the door of the rule exists: it has to be named as such.
  if (objetivo.length === 0) {
    const pide = checks
      .map((check) => `${formatMeters(check.cumpleDesde ?? check.limite)} de ${check.campo === 'alto' ? 'alto' : 'ancho'}`)
      .join(' y ');
    return noVerificable(
      exigido,
      `Ninguna partida se llama ${opts.nombrada}. Si las hay, cumplen: todas miden al menos ${pide}.`,
      medido,
    );
  }
  return veredicto('cumple', exigido, `${lista(objetivo.map((p) => p.name))} cumple.${opts.nota ? ` ${opts.nota}` : ''}`, medido);
}

/** Area measured by the backend for a partida, in m², or `null`. */
function areaMedida(conditions: readonly Condition[], measurements: readonly Measurement[], pattern: RegExp, qkey: string): number | null {
  const ids = new Set(named(conditions, pattern).map((condition) => condition.id));
  const values = measurements.filter((m) => ids.has(m.condition_id) && m.qkey === qkey && m.value !== null).map((m) => m.value as number);
  return values.length === 0 ? null : values.reduce((sum, value) => sum + value, 0);
}

type Contexto = {
  conditions: readonly Condition[];
  measurements: readonly Measurement[];
};

const MUROS_FALTA = 'una partida de muros';

/** The wall partidas of a sheet that can bound a ceiling. */
const murosDe = (conditions: readonly Condition[]): Condition[] =>
  named(conditions, MUROS, 'linear').filter((condition) => !NO_ES_MURO_DE_RECINTO.test(plain(condition.name)));

const LINEAL = 'linear' as const;

/**
 * The doors the name of the partida points out as those of a classroom. «Sala» alone is not: it is also «sala de calderas»,
 * «sala de máquinas» or «sala de profesores», and «aula» must not match inside «jaula».
 */
const DOCENTE = /\b(sala de clases?|sala de actividades|sala cuna|aulas?|docentes?|taller(es)?|laboratorios?|biblioteca)\b/;

const ALTURA_PARTIDA =
  'El alto de la partida es el del elemento, no la altura de piso a cielo del local en obra terminada (un muro puede pasar el cielo, y el cielo falso y el pavimento la bajan). Mídela en el corte.';

const SIN_PELDANOS =
  'El plano no tiene un campo para la huella ni la contrahuella de los peldaños: el alto y la profundidad de una partida son otra cosa. Mídelas en el detalle de la escalera.';

/** The ramps of the plan the article reaches are the ones whose name says so: a vehicular ramp is neither. */
const RAMPA_EVACUACION = ESCAPE;
const RAMPA_ACCESIBLE = /accesible|accesibilidad|universal|discapacidad|minusvali|movilidad reducida/;
const RAMPA_VEHICULAR = /vehicul|\bautos?\b|estacionamiento|garaje|camion/;

type RampasOpts = {
  /** The name of the partida says it is of the kind the rule is about. */
  especifica: RegExp;
  tipo: string;
  exigido: string;
  /** Over this slope the ramp fails whatever its length. */
  maximo: number;
  /** The article allows a steeper slope in a short stretch, and the plan does not give the length. */
  tramo?: boolean;
  arreglo: (name: string) => string;
};

/** Ramp slope: judged only on the partidas whose name says they are of the kind the article reaches. */
function rampas(conditions: readonly Condition[], opts: RampasOpts): Veredicto {
  const { exigido, tipo, maximo } = opts;
  const todas = named(conditions, RAMPAS);
  if (todas.length === 0) return noVerificable(exigido, 'La hoja no tiene una partida de rampas.');
  const propias = todas.filter((p) => senala(p.name, opts.especifica) && !RAMPA_VEHICULAR.test(plain(p.name)));
  if (propias.length === 0) {
    const dichas = todas.map((p) =>
      p.slope_pct > 0 ? `«${p.name}» dice ${formatPercent(p.slope_pct)}` : `«${p.name}» no dice la pendiente`,
    );
    return noVerificable(
      exigido,
      `La partida ${dichas.join('; ')}, pero ningún nombre dice que sea una rampa ${tipo}: el artículo no alcanza a las rampas vehiculares ni a las de otro uso. Si es ${tipo}, nómbrala así en la partida.`,
    );
  }
  const con = propias.filter((p) => p.slope_pct > 0);
  if (con.length === 0) return noVerificable(exigido, `Falta la pendiente de ${lista(propias.map((p) => p.name))}.`);
  const peor = con.reduce((a, b) => (b.slope_pct > a.slope_pct ? b : a));
  const medido = `${formatPercent(peor.slope_pct)} en «${peor.name}»`;
  if (peor.slope_pct > maximo) {
    return veredicto(
      'no_cumple',
      exigido,
      `Pendiente de «${peor.name}»: ${formatPercent(peor.slope_pct)}.`,
      medido,
      opts.arreglo(peor.name),
    );
  }
  if (opts.tramo && peor.slope_pct > 8) {
    const largo = Math.round(((12.8 - peor.slope_pct) / 0.5333) * 100) / 100;
    return noVerificable(
      exigido,
      `La partida «${peor.name}» dice ${formatPercent(peor.slope_pct)}: el tramo puede llegar a ${String(largo).replace('.', ',')} m (i % = 12,8 − 0,5333 · L). El plano no trae el largo del tramo.`,
      medido,
    );
  }
  if (con.length < propias.length) {
    return noVerificable(
      exigido,
      `Falta la pendiente de ${lista(propias.filter((p) => p.slope_pct <= 0).map((p) => p.name))}; las demás sí lo cumplen.`,
      medido,
    );
  }
  return veredicto(
    'cumple',
    exigido,
    `Pendiente de «${peor.name}»: ${formatPercent(peor.slope_pct)}.${opts.tramo ? ' Cada tramo no puede pasar de 9 m: intercala descansos.' : ''}`,
    medido,
  );
}

/** The evaluators, one per rule. They run only when the rule reaches the building. */
const EVALUADORES: Record<ReglaId, (ctx: Contexto) => Veredicto> = {
  'altura-habitable': ({ conditions }) =>
    soloMedida({
      partidas: murosDe(conditions),
      falta: MUROS_FALTA,
      campo: 'alto',
      exigido: '2,30 m de piso a cielo',
      que: 'El alto',
      motivo: ALTURA_PARTIDA,
    }),

  'altura-docente': ({ conditions }) =>
    soloMedida({
      partidas: murosDe(conditions),
      falta: MUROS_FALTA,
      campo: 'alto',
      exigido: '2,20 m de piso a cielo',
      que: 'El alto',
      motivo: ALTURA_PARTIDA,
    }),

  'altura-evacuacion': ({ conditions }) =>
    soloMedida({
      partidas: named(conditions, PASILLOS, LINEAL),
      falta: 'una partida de pasillos',
      campo: 'alto',
      exigido: '2,10 m libres',
      que: 'El alto',
      motivo:
        'El alto de la partida no es la altura libre del pasillo en obra terminada: no descuenta vigas, cielos falsos ni instalaciones que bajen. Mídela en el corte.',
    }),

  'pasillo-ancho': ({ conditions }) =>
    soloMedida({
      partidas: named(conditions, PASILLOS, LINEAL),
      falta: 'una partida de pasillos',
      campo: 'ancho',
      exigido: '1,10 m libres',
      que: 'El ancho',
      motivo:
        'El ancho que pide el artículo depende de la carga de ocupación de la superficie servida (mínimo 1,10 m) y el plano no la trae: compáralo con ese cálculo.',
    }),

  'escalera-ancho': ({ conditions }) =>
    soloMedida({
      partidas: named(conditions, ESCALERAS, LINEAL),
      falta: 'una partida de escaleras',
      campo: 'ancho',
      exigido: '1,10 m (hasta 50 personas)',
      que: 'El ancho',
      motivo:
        'El ancho que pide la tabla del artículo depende de la carga de ocupación que sirve la escalera (1,10 m hasta 50 personas, más con más carga) y el plano no la trae.',
    }),

  'escalera-huella': () => noVerificable('0,28 m como mínimo', SIN_PELDANOS),

  'escalera-contrahuella': () => noVerificable('entre 0,13 m y 0,18 m', SIN_PELDANOS),

  'rampa-evacuacion': ({ conditions }) =>
    rampas(conditions, {
      especifica: RAMPA_EVACUACION,
      tipo: 'de evacuación',
      exigido: '12 % como máximo',
      maximo: 12,
      arreglo: (name) => `Baja la pendiente de la rampa «${name}» a 12 % o menos.`,
    }),

  'rampa-accesible': ({ conditions }) =>
    rampas(conditions, {
      especifica: RAMPA_ACCESIBLE,
      tipo: 'accesible',
      exigido: '8 % en tramos de hasta 9 m (hasta 12 % en 1,5 m)',
      maximo: 12,
      tramo: true,
      arreglo: (name) => `Baja la pendiente de la rampa «${name}» a 8 %, o a 12 % solo en un tramo de 1,5 m.`,
    }),

  'pasillo-publico': ({ conditions }) => {
    const exigido = '1,50 m';
    const partidas = named(conditions, PASILLOS, LINEAL);
    if (partidas.length === 0) return noVerificable(exigido, 'La hoja no tiene una partida de pasillos.');
    const { con, sin } = medidas(partidas, 'ancho');
    if (con.length === 0) return noVerificable(exigido, `Falta el ancho de ${lista(sin)}.`);
    const peor = con.reduce((a, b) => (b.valor < a.valor ? b : a));
    const medido = `${formatMeters(peor.valor)} en «${peor.condition.name}»`;
    // «accesible» or «público» alone say nothing: only a name that says «atención de público» is the corridor of the rule.
    const propios = con.filter((m) => senala(m.condition.name, ATENCION_PUBLICO));
    const directo = propios.find((m) => m.valor < 1.5);
    if (directo) {
      return veredicto(
        'no_cumple',
        exigido,
        `Ancho de «${directo.condition.name}»: ${formatMeters(directo.valor)}.`,
        `${formatMeters(directo.valor)} en «${directo.condition.name}»`,
        `Ensancha el pasillo «${directo.condition.name}» a 1,50 m como mínimo.`,
      );
    }
    const propiosSinAncho = sin.filter((name) => senala(name, ATENCION_PUBLICO));
    if (propios.length > 0 && propiosSinAncho.length > 0) {
      return noVerificable(exigido, `Falta el ancho de ${lista(propiosSinAncho)}; las demás sí lo cumplen.`, medido);
    }
    if (propios.length > 0) {
      const mejor = propios.reduce((a, b) => (b.valor < a.valor ? b : a));
      return veredicto(
        'cumple',
        exigido,
        `${lista(propios.map((m) => m.condition.name))} mide ${formatMeters(mejor.valor)} o más.`,
        `${formatMeters(mejor.valor)} en «${mejor.condition.name}»`,
      );
    }
    if (peor.valor >= 1.5) {
      return noVerificable(
        exigido,
        `Ninguna partida se llama pasillo de atención al público. Si los hay, cumplen: todos miden al menos 1,50 m de ancho.${sin.length > 0 ? ` Falta el ancho de ${lista(sin)}.` : ''}`,
        medido,
      );
    }
    return noVerificable(
      exigido,
      `La partida «${peor.condition.name}» dice ${formatMeters(peor.valor)} y el plano no dice cuáles pasillos llevan a atención de público (que sea accesible no basta). Si lo es, ensánchalo a 1,50 m.`,
      medido,
    );
  },

  'puerta-libre': ({ conditions }) =>
    puertas({
      partidas: named(conditions, PUERTAS, 'count'),
      // Art. 4.1.7 n.4 gives the same measures to sliding and escape doors, but «corredera» alone says nothing: a closet door slides too.
      especificas: new RegExp(
        `puerta principal|\\b(acceso|ingreso|entrada) (principal|al edificio|a (la )?(unidad|vivienda|departamento|local))\\b|${ESCAPE.source}`,
      ),
      checks: [{ campo: 'ancho', limite: 0.9, nombre: 'Ancho' }],
      exigido: '0,90 m libre de paso',
      libre: true,
      tipo: 'las puertas de acceso o de escape',
      nombrada: 'puerta de acceso ni de escape',
      arreglo: (name) => `Ensancha la puerta «${name}» a 0,90 m libre de paso como mínimo.`,
    }),

  'puerta-escape': ({ conditions }) =>
    puertas({
      partidas: named(conditions, PUERTAS, 'count'),
      especificas: ESCAPE,
      checks: [
        { campo: 'ancho', limite: 0.85, nombre: 'Ancho de la hoja', cumpleDesde: 0.9 },
        { campo: 'alto', limite: 2, nombre: 'Alto' },
      ],
      exigido: 'hoja de 0,85 m (0,90 m en la salida de la escalera) y alto de 2,00 m',
      tipo: 'las puertas de escape',
      nombrada: 'puerta de escape',
      nota: 'Se toman el ancho y el alto de la partida como los de la hoja. El ancho libre de salida (mínimo 0,80 m) se confirma en el detalle de la puerta.',
      intermedio: (name, valor) =>
        `La partida «${name}» dice ${formatMeters(valor)}: basta para una puerta de escape (0,85 m), no para la puerta de salida de la escalera de evacuación en el piso de salida, que pide 0,90 m (art. 4.2.24, tercer inciso). El plano no dice cuál es.`,
      arreglo: (name, check) =>
        `Lleva la puerta «${name}» a ${formatMeters(check.limite)} de ${check.campo === 'alto' ? 'alto' : 'ancho de hoja'} como mínimo.`,
    }),

  'puerta-docente': ({ conditions }) =>
    // Under 0,80 m the door fails whatever the level and the leaves (one leaf asks 0,80 or 0,90 m, two leaves 0,60 m each:
    // 1,20 m). From 1,20 m it passes either way. In between it depends on the level and on the number of leaves.
    puertas({
      partidas: named(conditions, PUERTAS, 'count'),
      especificas: DOCENTE,
      checks: [{ campo: 'ancho', limite: 0.8, nombre: 'Ancho de la puerta', cumpleDesde: 1.2 }],
      exigido: 'hoja de 0,90 m (0,80 m en parvularios); en dos hojas, 0,60 m cada una',
      tipo: 'las puertas de los recintos docentes',
      nombrada: 'puerta de sala de clases, aula, taller ni laboratorio',
      intermedio: (name, valor) =>
        `La partida «${name}» dice ${formatMeters(valor)}: sirve de una hoja en un parvulario desde 0,80 m y en básica, media o superior desde 0,90 m, pero de dos hojas pide 1,20 m en total (0,60 m cada una). El plano no dice el nivel ni cuántas hojas tiene.`,
      arreglo: (name) => `Ensancha la puerta «${name}» a 0,80 m como mínimo (0,90 m de hoja fuera de parvularios).`,
    }),

  'puerta-docente-vano': ({ conditions }) =>
    puertas({
      partidas: named(conditions, PUERTAS, 'count'),
      especificas: DOCENTE,
      checks: [{ campo: 'alto', limite: 2, nombre: 'Alto del vano' }],
      exigido: 'vano de 2,00 m de alto',
      tipo: 'las puertas de los recintos docentes',
      nombrada: 'puerta de sala de clases, aula, taller ni laboratorio',
      arreglo: (name) => `Sube el vano de la puerta «${name}» a 2,00 m de alto como mínimo.`,
    }),

  'ventana-minima': () =>
    noVerificable(
      'al menos una ventana por local',
      'El plano no asigna ventanas a recintos: no se puede saber si cada local habitable tiene una.',
    ),

  'ventilacion-doceava': ({ conditions, measurements }) => {
    const exigido = '1/12 de la superficie de piso del local';
    const ventanas = areaMedida(conditions, measurements, VENTANAS, 'surfaceAreaSingleSide.SM');
    const piso = areaMedida(conditions, measurements, LOSAS, 'areaNoBackouts.SM');
    const dato =
      ventanas !== null && piso !== null && piso > 0
        ? ` Como referencia, las ventanas de la hoja suman ${formatArea(ventanas)} y la losa ${formatArea(piso)}.`
        : '';
    return noVerificable(exigido, `El plano no asigna ventanas ni superficie de piso a cada recinto, y la regla se mide por local.${dato}`);
  },
};

/** The sheet against the catalog. */
export function evaluar(input: NormaInput): Revision {
  const { destino, conditions, measurements } = input;
  const resultados: Resultado[] = REGLAS.map((regla) => {
    if (destino === null) {
      return {
        regla,
        ...noVerificable(regla.limite, 'Indica el tipo de edificación para saber si esta regla te alcanza.'),
      };
    }
    if (!regla.aplicaA.includes(destino)) {
      return {
        regla,
        ...veredicto('no_aplica', regla.limite, `No aplica a «${DESTINO_LABEL[destino]}». Alcance: ${regla.alcance}.`),
      };
    }
    const reserva = regla.reservas?.[destino];
    if (reserva) return { regla, ...noVerificable(regla.limite, reserva) };
    return { regla, ...EVALUADORES[regla.id]({ conditions, measurements }) };
  });
  return { resultados, resumen: resumir(resultados) };
}

export function resumir(resultados: readonly Resultado[]): Resumen {
  const count = (estado: Estado) => resultados.filter((r) => r.estado === estado).length;
  const cumplen = count('cumple');
  const noCumplen = count('no_cumple');
  const noAplican = count('no_aplica');
  return {
    total: resultados.length,
    aplican: resultados.length - noAplican,
    verificables: cumplen + noCumplen,
    cumplen,
    noCumplen,
    noVerificables: count('no_verificable'),
    noAplican,
  };
}

/** The results of a theme, in the order of the catalog. */
export const resultadosDelTema = (resultados: readonly Resultado[], tema: Tema): Resultado[] =>
  resultados.filter((r) => r.regla.tema === tema);

export const TEMAS_EN_ORDEN = TEMAS;
