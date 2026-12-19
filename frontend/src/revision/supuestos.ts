import { paths } from '../app/paths';
import { estaCerrada } from '../boleta/model';
import { fold } from '../materiales/elements';
import { specificationOf, tidy } from '../materiales/materialLines';
import { inchesToMeters } from '../conditions/dimensions';
import { UNSPECIFIED } from '../cotizaciones/model';
import { summarize } from '../itemizado/rows';
import { NEEDS } from '../pendientes/detect';
import { apuTotal, priceSource } from '../presupuesto/apu';
import { REFERENCE_ORIGIN } from '../presupuesto/examples';
import { summarizeOffer } from '../presupuesto/summary';
import { roundQuantity } from '../lib/quantities';
import type { RevisionInput } from './input';
import { metros, money, percent } from './format';
import type { Supuesto } from './types';

const base = (partial: Omit<Supuesto, 'tipo'>): Supuesto => ({ tipo: 'supuesto', ...partial });

const VERTICALES = /\b(muro|muros|tabique|tabiques|pared|paredes|pilar|pilares|columna|columnas)\b/;

/** The heights a partida was given by hand, with no aclaración behind it. Changing one moves every quantity that depends on it. */
export function alturasAsumidas(input: RevisionInput): Supuesto[] {
  const found: Supuesto[] = [];
  const confirmadas = new Set(
    input.aclaraciones.items.flatMap((item) => item.links.filter((link) => link.cambio.kind === 'dimension' && link.cambio.column === 'height_in').map((link) => link.conditionId)),
  );
  for (const condition of input.conditions) {
    if (condition.kind === 'area' || !condition.height_in || confirmadas.has(condition.id) || !VERTICALES.test(fold(condition.name))) continue;
    // What 10 cm more or less of height does to the rows that use the height and have a price.
    const alto = inchesToMeters(condition.height_in);
    let afecta = 0;
    for (const row of input.rows) {
      const price = input.prices[row.key];
      const type = row.qkey.split('.')[0] ?? '';
      if (row.conditionId !== condition.id || row.pending !== null || row.value === null || price === undefined) continue;
      if (!(NEEDS[condition.kind][type] ?? []).includes('height_in')) continue;
      afecta += roundQuantity(row.value, row.uom) * price * (0.1 / alto);
    }
    found.push(
      base({
        id: `sup:altura:${condition.id}`,
        gravedad: 'media',
        titulo: `Altura de «${condition.name}»: ${metros(condition.height_in)}`,
        detalle: 'La altura está escrita en la partida y ninguna aclaración del mandante la confirma. De ella dependen las superficies y los volúmenes.',
        origen: { modulo: 'medir', ref: condition.name },
        enlace: paths.itemizado(input.projectId),
        pregunta: `¿Cuál es la altura libre de «${condition.name}» en los pisos del proyecto? En el presupuesto se asumió ${metros(condition.height_in)}.`,
        partida: condition.name,
        impacto: afecta > 0 ? `Si la altura cambia 10 cm, afecta ${money(afecta, input.currency)} en la partida «${condition.name}».` : null,
        dato: { kind: 'altura', conditionId: condition.id },
      }),
    );
  }
  return found;
}

/** Overheads and profit while nobody saved them: they are the values the app starts with. */
export function porcentajesPorOmision(input: RevisionInput): Supuesto[] {
  // Without a measured partida the percentages move nothing: there is no offer to assume them for.
  if (input.presupuesto.saved || !input.rows.some((row) => row.pending === null && (row.value ?? 0) > 0)) return [];
  const { settings } = input.presupuesto;
  const direct = summarize(input.rows, input.prices).directCost;
  const efecto = (campo: 'gg' | 'utilidades'): string | null => {
    if (direct <= 0) return null;
    const antes = summarizeOffer(direct, settings, input.currency).neto;
    const despues = summarizeOffer(direct, { ...settings, [campo]: settings[campo] + 1 }, input.currency).neto;
    return `Si cambia un punto, el neto de la oferta varía ${money(despues - antes, input.currency)} en el presupuesto.`;
  };
  const nuevo = (campo: 'gg' | 'utilidades', nombre: string, pregunta: string): Supuesto =>
    base({
      id: `sup:porcentaje:${campo}`,
      gravedad: 'media',
      titulo: `${nombre}: ${percent(settings[campo])} por omisión`,
      detalle: 'Nadie guardó este porcentaje en el presupuesto: la oferta usa el valor con el que parte la aplicación.',
      origen: { modulo: 'presupuesto', ref: nombre },
      enlace: paths.presupuesto(input.projectId),
      pregunta,
      partida: null,
      impacto: efecto(campo),
      dato: { kind: 'porcentaje', campo },
    });
  return [
    nuevo('gg', 'Gastos generales', `¿Las bases fijan un porcentaje, o un máximo, para los gastos generales de la oferta? Hoy se asumió ${percent(settings.gg)}.`),
    nuevo('utilidades', 'Utilidades', `¿Las bases limitan las utilidades de la oferta? Hoy se asumió ${percent(settings.utilidades)}.`),
  ];
}

/** Items asked to suppliers with no brand, model or grade: the app shows them as «Falta especificar». */
export function cotizacionesSinEspecificar(input: RevisionInput): Supuesto[] {
  const found: Supuesto[] = [];
  for (const request of input.cotizaciones?.requests ?? []) {
    for (const item of request.items) {
      if (tidy(item.spec) !== '') continue;
      const precios = request.invitees.flatMap((invitee) => (invitee.prices[item.id] !== undefined ? [invitee.prices[item.id] as number] : []));
      const dispersion = precios.length >= 2 && item.quantity !== null ? (Math.max(...precios) - Math.min(...precios)) * item.quantity : 0;
      found.push(
        base({
          id: `sup:cotizacion:${request.id}:${item.id}`,
          gravedad: 'media',
          titulo: `«${item.description}»: ${UNSPECIFIED}`,
          detalle: `Se está cotizando sin marca, modelo ni calidad definidos en «${request.name}». Cada proveedor cotiza lo que entiende.`,
          origen: { modulo: 'cotizaciones', ref: request.name },
          enlace: paths.cotizaciones(input.projectId),
          pregunta: `¿Cuál es la especificación de «${item.description}» (${request.kind === 'materiales' ? 'formato, marca de referencia y calidad' : 'alcance, norma aplicable y estándar de calidad'})?`,
          partida: request.name,
          impacto: dispersion > 0 ? `Si cambia, afecta hasta ${money(dispersion, input.currency)} en «${request.name}» (la diferencia entre las cotizaciones recibidas).` : null,
          dato: { kind: 'cotizacion', requestId: request.id, itemId: item.id },
        }),
      );
    }
  }
  return found;
}

/** Materials with no grade or brand, or no material at all in a project that already has quantities. */
export function materialesSinEspecificar(input: RevisionInput): Supuesto[] {
  const items = input.materiales?.items ?? [];
  const medido = input.rows.some((row) => row.pending === null && (row.value ?? 0) > 0);
  if (items.length === 0) {
    if (!medido) return [];
    return [
      base({
        id: 'sup:materiales-vacios',
        gravedad: 'media',
        titulo: 'No se declaró ningún material',
        detalle: 'Hay cantidades medidas y la lista de materiales está vacía: el hormigón, el acero y las terminaciones no tienen grado ni calidad.',
        origen: { modulo: 'materiales', ref: 'Lista de materiales' },
        enlace: paths.materiales(input.projectId),
        pregunta: '¿Las especificaciones técnicas definen los grados de hormigón, la calidad del acero y las terminaciones de la obra? Aún no se declaró ningún material.',
        partida: null,
        impacto: null,
        dato: { kind: 'nota' },
      }),
    ];
  }
  const conditions = new Map(input.conditions.map((condition) => [condition.id, condition.name]));
  const found: Supuesto[] = [];
  for (const item of items) {
    const name = tidy(item.name);
    if (name === '' || specificationOf(item) !== null) continue;
    const partida = conditions.get(item.conditionId) ?? null;
    const que = item.kind === 'estructural' ? 'grado o clase' : 'marca, modelo y color';
    found.push(
      base({
        id: `sup:material:${item.id}`,
        gravedad: 'media',
        titulo: `«${name}»: ${UNSPECIFIED}`,
        detalle: `Falta ${que} en la lista de materiales${partida ? `, partida «${partida}»` : ''}.`,
        origen: { modulo: 'materiales', ref: name },
        enlace: paths.materiales(input.projectId),
        pregunta: `¿Cuál es el ${que} de «${name}»${partida ? ` en «${partida}»` : ''}?`,
        partida,
        impacto: null,
        dato: item.kind === 'estructural' ? { kind: 'material', itemId: item.id } : { kind: 'nota' },
      }),
    );
  }
  return found;
}

/** Prices that come from an APU of reference: an invented example the person never replaced. */
export function preciosDeEjemplo(input: RevisionInput): Supuesto[] {
  const found: Supuesto[] = [];
  for (const row of input.rows) {
    const apu = input.apus[row.key];
    const price = input.prices[row.key];
    if (!apu || apu.origin !== REFERENCE_ORIGIN || price === undefined || priceSource(apu, price, input.currency) !== 'apu') continue;
    const subtotal = row.pending === null && row.value !== null ? roundQuantity(row.value, row.uom) * price : null;
    found.push(
      base({
        id: `sup:precio-ejemplo:${row.key}`,
        gravedad: 'media',
        titulo: `«${row.name}»: precio de ejemplo`,
        detalle: `El precio de ${money(apuTotal(apu, input.currency), input.currency)} sale de un APU de referencia, no de una cotización ni de las bases.`,
        origen: { modulo: 'presupuesto', ref: row.name },
        enlace: paths.presupuesto(input.projectId),
        pregunta: `¿Las bases indican un precio, un proveedor o una marca de referencia para «${row.name}»? Hoy se valoriza con un precio de ejemplo.`,
        partida: row.name,
        impacto: subtotal ? `Si el precio cambia 10 %, afecta ${money(subtotal * 0.1, input.currency)} en la partida «${row.name}».` : null,
        dato: { kind: 'nota' },
      }),
    );
  }
  return found;
}

/** The dates of the bases that Gestión still does not have, once the project started to use it. */
export function fechasSinDato(input: RevisionInput): Supuesto[] {
  const gestion = input.gestion;
  if (!gestion) return [];
  const { fechas } = gestion;
  const enUso = gestion.tareas.length > 0 || [fechas.cierre, fechas.consultas, fechas.respuestas, fechas.visita].some((day) => day !== null);
  if (!enUso) return [];
  const found: Supuesto[] = [];
  const nuevo = (id: string, titulo: string, pregunta: string, ref: string) =>
    found.push(
      base({
        id: `sup:fecha:${id}`,
        gravedad: 'media',
        titulo,
        detalle: 'Gestión no tiene este dato y las alertas de plazos no se pueden calcular sin él.',
        origen: { modulo: 'gestion', ref },
        enlace: paths.gestion(input.projectId),
        pregunta,
        partida: null,
        impacto: null,
        dato: { kind: 'nota' },
      }),
    );
  if (fechas.cierre === null) nuevo('cierre', 'Falta la fecha de cierre de la licitación', '¿Cuál es la fecha y la hora de cierre para presentar la oferta?', 'Cierre');
  const seriedad = gestion.boletas.find((boleta) => boleta.tipo === 'seriedad' && !estaCerrada(boleta));
  if (seriedad && seriedad.vigenciaExigida === null && seriedad.vigenciaMinima === null) {
    nuevo('boleta', 'Falta la vigencia que exige la boleta', '¿Cuántos días de vigencia, contados desde el cierre, debe tener la boleta de garantía de seriedad de la oferta?', 'Boleta de garantía');
  }
  return found;
}

export const REGLAS_SUPUESTO = [
  alturasAsumidas,
  porcentajesPorOmision,
  cotizacionesSinEspecificar,
  materialesSinEspecificar,
  preciosDeEjemplo,
  fechasSinDato,
] as const;
