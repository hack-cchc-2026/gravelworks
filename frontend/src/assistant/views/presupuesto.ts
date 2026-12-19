import { paths } from '../../app/paths';
import { formatMoney } from '../../itemizado/money';
import { usePrices } from '../../itemizado/prices';
import { summarize } from '../../itemizado/rows';
import { useItemizado } from '../../itemizado/useItemizado';
import { missingRows, summarizeOffer, formatPercent, type Percentages } from '../../presupuesto/summary';
import { usePresupuestoSettings } from '../../presupuesto/stores';
import type { AgentQuestion, ViewAgentContext } from '../viewAgent/types';
import { priceQuestions, type ItemizadoData } from './itemizado';
import { link, LOADING, say } from './shared';

export type PresupuestoData = ItemizadoData & { percentages: Percentages };

function offerQuestion({ projectId, rows, prices, currency, loaded, percentages }: PresupuestoData): AgentQuestion {
  return {
    id: 'oferta',
    label: '¿Cuánto es la oferta con IVA?',
    match: [['oferta', 'iva'], ['cuanto', 'oferta'], ['total', 'oferta'], ['con', 'iva'], ['neto'], ['utilidades']],
    answer: () => {
      if (!loaded) return LOADING;
      const summary = summarize(rows, prices);
      const missing = missingRows(summary);
      if (rows.length - missing === 0) return say('Todavía no hay oferta: ninguna fila tiene a la vez cantidad medida y precio.', link('Ir al Itemizado', paths.itemizado(projectId)));
      const offer = summarizeOffer(summary.directCost, percentages, currency);
      const money = (value: number) => formatMoney(value, currency);
      const partial = missing > 0 ? `\n\nEs **parcial**: faltan ${missing} ${missing === 1 ? 'fila' : 'filas'} por medir o por precio.` : '';
      return say(
        `La oferta es **${money(offer.total)}** con IVA.\n\n- Costo directo: ${money(offer.directCost)}\n- Gastos generales (${formatPercent(percentages.gg)}): ${money(offer.gg)}\n- Utilidades (${formatPercent(percentages.utilidades)}): ${money(offer.utilidades)}\n- Imprevistos (${formatPercent(percentages.imprevistos)}): ${money(offer.imprevistos)}\n- Neto: ${money(offer.neto)}\n- IVA: ${money(offer.iva)}${partial}`,
        link('Ver el flujo de caja', paths.flujo(projectId)),
      );
    },
  };
}

/** The agent of Presupuesto: the price questions of Itemizado, plus the offer built from the percentages. */
export function buildPresupuestoView(data: PresupuestoData): ViewAgentContext {
  return { id: 'presupuesto', name: 'Presupuesto', projectId: data.projectId, questions: [...priceQuestions(data), offerQuestion(data)] };
}

export function usePresupuestoView(projectId: string): ViewAgentContext {
  const itemizado = useItemizado(projectId);
  const { prices, currency } = usePrices(projectId);
  const { settings } = usePresupuestoSettings(projectId);
  return buildPresupuestoView({ projectId, rows: itemizado.rows, prices, currency, loaded: itemizado.isReady, percentages: settings });
}
