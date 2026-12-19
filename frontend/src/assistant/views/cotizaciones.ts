import { paths } from '../../app/paths';
import { buildComparison, daysLeftText, summarizeRequest } from '../../cotizaciones/board';
import { formatDay, todayOf, type Day } from '../../cotizaciones/dates';
import { REQUEST_KIND_LABEL, type QuoteRequest } from '../../cotizaciones/model';
import { alertasDelProyecto, useAjustes } from '../../cotizaciones/condiciones/ajustes';
import type { AlertaCondicion } from '../../cotizaciones/condiciones/alertas';
import { useCotizaciones } from '../../cotizaciones/store';
import { formatMoney, type Currency } from '../../itemizado/money';
import { priceKey, usePrices, type Prices } from '../../itemizado/prices';
import type { AgentAction, ViewAgentContext } from '../viewAgent/types';
import { bullets, link, plural, say } from './shared';

export type CotizacionesHandlers = { /** Opens the form «Nueva solicitud» of the screen. */ crearSolicitud?: () => void };

export type CotizacionesData = {
  projectId: string;
  requests: readonly QuoteRequest[];
  today: Day;
  /** Unit prices the itemizado has now, to tell a price that would change something from one that would not. */
  prices: Prices;
  currency: Currency;
  /** The alerts of the conditions of the quotes (validity, exchange rate, exclusions), as the screen shows them. */
  alertas: readonly AlertaCondicion[];
  /** Writes a unit price in the itemizado. Only called after the person confirms. */
  setPrice: (conditionId: string, qkey: string, value: number) => void;
};

export function buildCotizacionesView(data: CotizacionesData, handlers: CotizacionesHandlers = {}): ViewAgentContext {
  const { projectId, requests, today, prices, currency, alertas, setPrice } = data;
  const here = link('Ir a Cotizaciones', paths.cotizaciones(projectId));
  const create: AgentAction[] = handlers.crearSolicitud ? [{ kind: 'open', label: 'Crear solicitud', command: 'crear-solicitud' }] : [];
  const empty = say('Todavía no hay solicitudes de cotización en este proyecto.', ...create);
  const money = (value: number) => formatMoney(value, currency);

  return {
    id: 'cotizaciones',
    name: 'Cotizaciones',
    projectId,
    commands: handlers.crearSolicitud ? { 'crear-solicitud': handlers.crearSolicitud } : undefined,
    questions: [
      {
        id: 'sin-respuesta',
        label: '¿Qué solicitudes no tienen respuesta?',
        match: [['sin', 'respuesta'], ['no', 'respondido'], ['no', 'respondieron'], ['solicitudes', 'respuesta'], ['quien', 'falta', 'responder']],
        answer: () => {
          if (requests.length === 0) return empty;
          const lines = requests.flatMap((request) => {
            const board = summarizeRequest(request, today);
            if (board.unanswered.length === 0) return [];
            return [`${request.name}: ${plural(board.unanswered.length, 'invitado sin respuesta', 'invitados sin respuesta')} (${board.unanswered.map((invitee) => invitee.name).join(', ')})${board.nobodyCanQuote ? ', y nadie puede cotizar' : ''}`];
          });
          if (lines.length === 0) return say('Todos los invitados de todas las solicitudes respondieron.');
          return say(`**Solicitudes con invitados sin respuesta**:\n\n${bullets(lines)}`, here);
        },
      },
      {
        id: 'vencen-antes-del-cierre',
        label: '¿Qué cotizaciones vencen antes del cierre?',
        match: [['cotizaciones', 'vencen'], ['vencen', 'cierre'], ['vence', 'cierre'], ['plazo', 'respuesta'], ['antes', 'cierre']],
        answer: () => {
          if (requests.length === 0) return empty;
          const validity = alertas.filter((alerta) => alerta.tipo === 'vence-antes-del-cierre' || alerta.tipo === 'vence-pronto');
          const waiting = requests.flatMap((request) => {
            const board = summarizeRequest(request, today);
            if (board.missing.length === 0) return [];
            return [`${request.name}: el plazo de respuesta es el ${formatDay(request.responseDeadline)} (${daysLeftText(board.daysLeft).toLowerCase()}) y faltan ${plural(board.missing.length, 'ítem', 'ítems')} sin precio; el cierre es el ${formatDay(request.closingDate)}.`];
          });
          const parts: string[] = [];
          if (validity.length > 0) parts.push(`**${plural(validity.length, 'cotización vence', 'cotizaciones vencen')} antes del cierre o están por vencer**:\n\n${bullets(validity.map((alerta) => alerta.texto))}`);
          else parts.push('Ninguna cotización recibida vence antes del cierre ni en los próximos días.');
          if (waiting.length > 0) parts.push(`**Plazos de respuesta que siguen corriendo**:\n\n${bullets(waiting)}`);
          return say(parts.join('\n\n'), here);
        },
      },
      {
        id: 'mas-barato',
        label: '¿Cuál es el proveedor más barato por ítem?',
        match: [['mas', 'barato'], ['menor', 'precio'], ['mejor', 'precio'], ['proveedor', 'barato'], ['comparativo']],
        answer: () => {
          if (requests.length === 0) return empty;
          const lines: string[] = [];
          const actions: AgentAction[] = [];
          for (const request of requests) {
            for (const row of buildComparison(request).rows) {
              const lowest = row.cells.filter((cell) => cell.lowest && cell.price !== null);
              if (lowest.length === 0) continue;
              const price = lowest[0].price as number;
              lines.push(`${row.item.description}: ${lowest.map((cell) => cell.invitee.name).join(' o ')}, ${money(price)}`);
              const target = row.item.link;
              if (target && actions.length < 3 && prices[priceKey(target.conditionId, target.qkey)] !== price) {
                const current = prices[priceKey(target.conditionId, target.qkey)];
                actions.push({
                  kind: 'apply',
                  label: `Usar este precio: ${row.item.description}`,
                  question:
                    current === undefined
                      ? `¿Escribir ${money(price)} como precio unitario de ${target.partida} en el itemizado?`
                      : `¿Escribir ${money(price)} como precio unitario de ${target.partida}? Reemplaza ${money(current)} en el itemizado.`,
                  confirmLabel: 'Usar precio',
                  done: `Listo: ${target.partida} quedó en ${money(price)} en el itemizado.`,
                  run: () => setPrice(target.conditionId, target.qkey, price),
                });
              }
            }
          }
          if (lines.length === 0) return say('Todavía no hay precios recibidos: no puedo comparar proveedores.', here);
          return say(`**Menor precio por ítem**:\n\n${bullets(lines, 8)}\n\nLos ítems sin precio de nadie no aparecen.`, ...actions, here);
        },
      },
      {
        id: 'items-sin-precio',
        label: '¿Qué ítems siguen sin precio?',
        match: [['items', 'sin', 'precio'], ['sin', 'precio'], ['falta', 'precio'], ['faltan', 'precios'], ['sin', 'cotizar']],
        answer: () => {
          if (requests.length === 0) return empty;
          const lines = requests.flatMap((request) => {
            const board = summarizeRequest(request, today);
            return board.missing.length === 0 ? [] : [`${request.name} (${REQUEST_KIND_LABEL[request.kind]}): ${board.missing.map((item) => item.description).join(', ')}`];
          });
          if (lines.length === 0) return say('Todos los ítems tienen precio de al menos un invitado.');
          return say(`**Ítems que nadie ha cotizado**:\n\n${bullets(lines)}`, here, ...create);
        },
      },
    ],
  };
}

export function useCotizacionesView(projectId: string, handlers: CotizacionesHandlers = {}): ViewAgentContext {
  const { requests } = useCotizaciones(projectId);
  const { prices, currency, setPrice } = usePrices(projectId);
  const ajustes = useAjustes(projectId);
  const today = todayOf();
  const alertas = alertasDelProyecto(projectId, { requests }, ajustes, { hoy: today, preciosItemizado: prices, moneda: currency });
  return buildCotizacionesView({ projectId, requests, today, prices, currency, alertas, setPrice }, handlers);
}
