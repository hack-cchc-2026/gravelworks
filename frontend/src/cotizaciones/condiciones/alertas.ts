import { formatMoney, type Currency } from '../../itemizado/money';
import { priceKey, type Prices } from '../../itemizado/prices';
import { priceOf } from '../board';
import { daysBetween, type Day } from '../dates';
import type { Invitee, QuoteRequest } from '../model';
import { condicionesDe } from './corregir';
import { MOTIVO_FRASE } from './describir';
import { formatDiaMes, formatNumero } from './numeros';
import { MONEDA_LABEL, type Condicion, type CondicionDe, type Correcciones, type Moneda } from './types';

/** The rate of today may differ from the one the quote used by this much before it is worth a warning. */
export const UMBRAL_TIPO_CAMBIO = 0.03;
/** An offer that expires in this many days or fewer is about to expire. */
export const DIAS_POR_VENCER = 5;

/** What «hoy» is for each currency, in pesos. `null` or missing: the person has not written it yet. */
export type TiposDeCambio = Partial<Record<Moneda, number | null>>;

export type ContextoAlertas = {
  hoy: Day;
  /** Close of the tender, from the key dates of Gestión when they exist. Without it, the one of the request. */
  cierre: Day | null;
  tiposDeCambio: TiposDeCambio;
  /** What the person corrected of the conditions that were read, by invitee. */
  correcciones?: Correcciones;
  /** Ids of the alerts the person dismissed. */
  descartadas?: ReadonlySet<string>;
  /** The currency of the prices of the project. Default: pesos. */
  moneda?: Currency;
  /** The unit prices of the itemizado: with them, a variable price says which partida is using it. */
  preciosItemizado?: Prices;
};

export type TipoAlerta = 'vence-antes-del-cierre' | 'vence-pronto' | 'tipo-de-cambio' | 'precio-variable' | 'exclusion' | 'iva-distinto';

export type AlertaCondicion = {
  /** Stable while the situation is the same, so a dismissal is remembered and a new situation asks again. */
  id: string;
  tipo: TipoAlerta;
  tone: 'danger' | 'warning';
  requestId: string;
  /** The invitee it is about, or `null` when it is about the whole comparison. */
  inviteeId: string | null;
  texto: string;
  /** What the person should know to judge it: where it was read, how it was counted. */
  detalle: string[];
  /** The items it touches. Empty when it touches the whole quote. */
  itemIds: string[];
};

export const notasDe = (invitee: Pick<Invitee, 'notes'>): string => invitee.notes ?? '';

/** The conditions of an invitee, read from its notes and corrected by the person. */
export function condicionesDeInvitado(invitee: Invitee, contexto: Pick<ContextoAlertas, 'hoy' | 'correcciones'>): Condicion[] {
  return condicionesDe(notasDe(invitee), { hoy: contexto.hoy, recibidoEl: invitee.receivedAt }, contexto.correcciones?.[invitee.id]);
}

const primera = <T extends Condicion['tipo']>(condiciones: readonly Condicion[], tipo: T): CondicionDe<T> | undefined =>
  condiciones.find((condicion): condicion is CondicionDe<T> => condicion.tipo === tipo);

const dicha = (condicion: Condicion) => `Dice: «${condicion.fragmento}».`;

function enDias(dias: number): string {
  if (dias === 0) return 'hoy';
  if (dias === 1) return 'mañana';
  return `en ${dias} días`;
}

function hace(dias: number): string {
  return dias === 1 ? 'ayer' : `hace ${dias} días`;
}

function lista(nombres: readonly string[]): string {
  if (nombres.length <= 1) return nombres[0] ?? '';
  return `${nombres.slice(0, -1).join(', ')} y ${nombres[nombres.length - 1]}`;
}

/** The effect, in the currency of the prices, of the rate moving from `supuesto` to `hoy` over what the invitee quoted. */
function efectoDelCambio(request: QuoteRequest, invitee: Invitee, razon: number): { efecto: number; sinCantidad: number; conPrecio: number } {
  let efecto = 0;
  let sinCantidad = 0;
  let conPrecio = 0;
  for (const item of request.items) {
    const precio = priceOf(invitee, item.id);
    if (precio === null) continue;
    conPrecio += 1;
    if (item.quantity === null) {
      sinCantidad += 1;
      continue;
    }
    efecto += precio * item.quantity * razon;
  }
  return { efecto, sinCantidad, conPrecio };
}

function itemsQueUsanElPrecio(request: QuoteRequest, invitee: Invitee, precios: Prices | undefined): string[] {
  if (!precios) return [];
  return request.items
    .filter((item) => {
      const precio = priceOf(invitee, item.id);
      return item.link !== null && precio !== null && precios[priceKey(item.link.conditionId, item.link.qkey)] === precio;
    })
    .map((item) => item.id);
}

function nombresDeItems(request: QuoteRequest, ids: readonly string[]): string {
  const nombres = ids.map((id) => request.items.find((item) => item.id === id)?.description ?? '').filter((nombre) => nombre !== '');
  return nombres.length <= 3 ? lista(nombres) : `${nombres.slice(0, 3).join(', ')} y ${nombres.length - 3} más`;
}

/**
 * What the notes of the quotes of a request say that deserves a look: an offer that expires before the tender closes or soon, a rate
 * that moved, a price that can change, what the quote does not include and quotes that do not count IVA the same way. Pure: `hoy`, the
 * close, the rates of today and what was dismissed come in `contexto`. Nothing here touches a price.
 */
export function alertasDeCondiciones(request: QuoteRequest, contexto: ContextoAlertas): AlertaCondicion[] {
  const cierre = contexto.cierre ?? request.closingDate;
  const moneda = contexto.moneda ?? 'CLP';
  const alertas: AlertaCondicion[] = [];
  const conIva: { invitee: Invitee; incluido: boolean }[] = [];

  for (const invitee of request.invitees) {
    if (invitee.status === 'declino') continue;
    const condiciones = condicionesDeInvitado(invitee, contexto);
    if (condiciones.length === 0) continue;
    const base = { requestId: request.id, inviteeId: invitee.id };
    const nombre = invitee.name.trim() || 'Un invitado';

    const validez = primera(condiciones, 'validez');
    if (validez && validez.valor.vence !== null) {
      const vence = validez.valor.vence;
      const falta = daysBetween(contexto.hoy, vence);
      const detalle = [dicha(validez), ...validez.avisos];
      if (falta < 0) {
        alertas.push({
          ...base,
          id: `${request.id}:${invitee.id}:vencida:${vence}`,
          tipo: 'vence-pronto',
          tone: 'danger',
          texto: `La cotización de ${nombre} venció el ${formatDiaMes(vence)} (${hace(-falta)}). Pide una cotización vigente.`,
          detalle,
          itemIds: [],
        });
      } else {
        if (vence < cierre) {
          alertas.push({
            ...base,
            id: `${request.id}:${invitee.id}:antes-del-cierre:${vence}:${cierre}`,
            tipo: 'vence-antes-del-cierre',
            tone: 'danger',
            texto: `La cotización de ${nombre} vence el ${formatDiaMes(vence)}, antes del cierre del ${formatDiaMes(cierre)}. Pide extender la validez.`,
            detalle,
            itemIds: [],
          });
        }
        if (falta <= DIAS_POR_VENCER) {
          alertas.push({
            ...base,
            id: `${request.id}:${invitee.id}:por-vencer:${vence}`,
            tipo: 'vence-pronto',
            tone: 'warning',
            texto: `La cotización de ${nombre} vence el ${formatDiaMes(vence)} (${enDias(falta)}). Confirma el precio o pide extender la validez.`,
            detalle,
            itemIds: [],
          });
        }
      }
    }

    for (const cambio of condiciones.filter((condicion): condicion is CondicionDe<'tipo-cambio'> => condicion.tipo === 'tipo-cambio')) {
      const supuesto = cambio.valor.valor;
      const hoy = contexto.tiposDeCambio[cambio.valor.moneda];
      if (supuesto === null || hoy === null || hoy === undefined || !(hoy > 0) || !(supuesto > 0)) continue;
      const razon = hoy / supuesto - 1;
      // Rounded, so a rate that is exactly 3 % away does not pass because of how decimals are stored.
      if (Math.abs(Math.round(razon * 1e6) / 1e6) <= UMBRAL_TIPO_CAMBIO) continue;
      const { efecto, sinCantidad, conPrecio } = efectoDelCambio(request, invitee, razon);
      const porcentaje = `${razon > 0 ? '+' : '-'}${formatNumero(Math.abs(razon) * 100, 1)} %`;
      const redondeado = moneda === 'CLP' ? Math.round(efecto / 1000) * 1000 : Math.round(efecto * 100) / 100;
      const monto = `${efecto < 0 ? '-' : '+'}${formatMoney(Math.abs(redondeado), moneda)}`;
      const nota = sinCantidad > 0 ? ` (${sinCantidad === 1 ? '1 ítem sin cantidad no se suma' : `${sinCantidad} ítems sin cantidad no se suman`})` : '';
      const resto =
        conPrecio === 0
          ? '. Todavía no hay precios para calcular el efecto.'
          : conPrecio === sinCantidad
            ? `. Faltan las cantidades de sus ítems para calcular el efecto.`
            : `, unos ${monto} en sus ítems${nota}.`;
      const nombreMoneda = MONEDA_LABEL[cambio.valor.moneda].toLowerCase();
      alertas.push({
        ...base,
        id: `${request.id}:${invitee.id}:cambio:${cambio.valor.moneda}:${supuesto}:${hoy}`,
        tipo: 'tipo-de-cambio',
        tone: 'warning',
        texto: `${nombre} cotizó con ${nombreMoneda} a ${formatNumero(supuesto)}; hoy está a ${formatNumero(hoy)}: ${porcentaje}${resto}`,
        detalle: [dicha(cambio), 'El efecto supone que sus precios están calculados con ese tipo de cambio y se mueven en la misma proporción.'],
        itemIds: request.items.filter((item) => priceOf(invitee, item.id) !== null).map((item) => item.id),
      });
    }

    const variacion = primera(condiciones, 'variacion');
    if (variacion) {
      const usados = itemsQueUsanElPrecio(request, invitee, contexto.preciosItemizado);
      const frase = MOTIVO_FRASE[variacion.valor.motivo];
      alertas.push({
        ...base,
        id: `${request.id}:${invitee.id}:variable:${variacion.valor.motivo}`,
        tipo: 'precio-variable',
        tone: 'warning',
        texto:
          usados.length > 0
            ? `El precio de ${nombre} ${frase} y lo usa ${nombresDeItems(request, usados)}. Confírmalo antes de adjudicar.`
            : `El precio de ${nombre} ${frase}. Confírmalo antes de usarlo.`,
        detalle: [dicha(variacion)],
        itemIds: usados,
      });
    }

    for (const exclusion of condiciones.filter((condicion): condicion is CondicionDe<'exclusion'> => condicion.tipo === 'exclusion')) {
      const conceptos = exclusion.valor.conceptos.join(', ');
      alertas.push({
        ...base,
        id: `${request.id}:${invitee.id}:exclusion:${conceptos.toLowerCase()}`,
        tipo: 'exclusion',
        tone: 'warning',
        texto: `${nombre} no incluye ${conceptos}. Considéralo al comparar con las otras cotizaciones.`,
        detalle: [dicha(exclusion)],
        itemIds: [],
      });
    }

    const iva = primera(condiciones, 'iva');
    if (iva && condiciones.filter((condicion) => condicion.tipo === 'iva' && condicion.valor.incluido !== iva.valor.incluido).length === 0) {
      conIva.push({ invitee, incluido: iva.valor.incluido });
    }
  }

  const netos = conIva.filter((registro) => !registro.incluido).map((registro) => registro.invitee);
  const incluidos = conIva.filter((registro) => registro.incluido).map((registro) => registro.invitee);
  if (netos.length > 0 && incluidos.length > 0) {
    alertas.push({
      id: `${request.id}:iva:${[...netos, ...incluidos].map((invitee) => invitee.id).sort().join(',')}`,
      tipo: 'iva-distinto',
      tone: 'warning',
      requestId: request.id,
      inviteeId: null,
      texto: `Las cotizaciones no cuentan el IVA igual: valores netos en ${lista(netos.map((invitee) => invitee.name))} y con IVA en ${lista(incluidos.map((invitee) => invitee.name))}. Compáralas con el mismo criterio.`,
      detalle: [],
      itemIds: [],
    });
  }

  const descartadas = contexto.descartadas;
  const visibles = descartadas ? alertas.filter((alerta) => !descartadas.has(alerta.id)) : alertas;
  // The most serious first; inside each tone, the order of the request.
  return [...visibles.filter((alerta) => alerta.tone === 'danger'), ...visibles.filter((alerta) => alerta.tone === 'warning')];
}

/** The alerts of one invitee, to show next to its name in the comparison. */
export const alertasDeInvitado = (alertas: readonly AlertaCondicion[], inviteeId: string): AlertaCondicion[] =>
  alertas.filter((alerta) => alerta.inviteeId === inviteeId);

/** The alerts that are about the whole comparison and not about one invitee. */
export const alertasGenerales = (alertas: readonly AlertaCondicion[]): AlertaCondicion[] => alertas.filter((alerta) => alerta.inviteeId === null);
