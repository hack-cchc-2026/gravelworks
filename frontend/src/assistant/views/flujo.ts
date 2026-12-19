import { paths } from '../../app/paths';
import { flujoContractOf } from '../../flujo/contract';
import { buildFlujo, CURVE_LABEL, monthLabel, type FlujoParams, type FlujoPlan } from '../../flujo/model';
import { useFlujoParams } from '../../flujo/store';
import { useBudgetTotal } from '../../flujo/useContract';
import { formatMoney, type Currency } from '../../itemizado/money';
import { formatPercent } from '../../presupuesto/summary';
import type { ViewAgentContext } from '../viewAgent/types';
import { link, LOADING, say } from './shared';

export type FlujoData = { projectId: string; plan: FlujoPlan; params: FlujoParams; currency: Currency; fromBudget: boolean; partial: boolean; loaded: boolean };

export function buildFlujoView({ projectId, plan, params, currency, fromBudget, partial, loaded }: FlujoData): ViewAgentContext {
  const money = (value: number) => formatMoney(value, currency);
  const budget = link('Ver Presupuesto', paths.presupuesto(projectId));
  const here = link('Ir al Flujo de caja', paths.flujo(projectId));
  const noContract = say('Todavía no hay monto de contrato: ni el presupuesto tiene filas con precio ni se escribió un monto a mano.', budget);
  const ready = loaded && plan.contract > 0;
  const partialNote = partial ? ' El monto es parcial: el presupuesto tiene filas sin medir o sin precio.' : '';

  return {
    id: 'flujo',
    name: 'Flujo de caja',
    projectId,
    questions: [
      {
        id: 'peak',
        label: '¿En qué mes es el peak de gasto?',
        match: [['peak'], ['pico'], ['mes', 'mayor'], ['mayor', 'estado'], ['mayor', 'gasto'], ['maximo']],
        answer: () => {
          if (!loaded) return LOADING;
          if (!ready) return noContract;
          const estados = plan.rows.filter((row) => row.kind === 'estado');
          const top = estados.reduce((best, row) => (row.gross > best.gross ? row : best), estados[0]);
          if (estados.every((row) => row.gross === estados[0].gross)) {
            return say(`Con la curva ${CURVE_LABEL[params.curve].toLowerCase()} no hay un peak: cada mes se factura lo mismo, ${money(estados[0].gross)} brutos.${partialNote}`, here);
          }
          return say(
            `El mayor estado de pago es el **${monthLabel(top)}**: ${money(top.gross)} brutos, el ${formatPercent((top.gross / plan.contract) * 100)} del contrato.\n\nOjo: este flujo muestra lo que paga el mandante, no tus gastos de obra. Uso el estado de pago bruto, antes de descuentos, como medida del mes de mayor movimiento.${partialNote}`,
            here,
          );
        },
      },
      {
        id: 'contrato',
        label: '¿Cuál es el monto del contrato y de dónde sale?',
        match: [['monto', 'contrato'], ['cuanto', 'contrato'], ['de', 'donde', 'sale'], ['contrato']],
        answer: () => {
          if (!loaded) return LOADING;
          if (!ready) return noContract;
          return say(`El contrato es de **${money(plan.contract)}** (sin IVA). ${fromBudget ? 'Sale de la oferta del Presupuesto.' : 'Es un monto escrito a mano en esta vista.'}${partialNote}`, fromBudget ? budget : here);
        },
      },
      {
        id: 'anticipo-retencion',
        label: '¿Cuánto es el anticipo y la retención?',
        match: [['anticipo'], ['retencion'], ['devuelve', 'retencion'], ['cuando', 'devuelve']],
        answer: () => {
          if (!loaded) return LOADING;
          if (!ready) return noContract;
          const retention = plan.returnMonth === null ? 'No se retiene nada.' : `Se retienen **${money(plan.retained)}** y se devuelven en el mes ${plan.returnMonth}.`;
          return say(`El anticipo es de **${money(plan.advance)}** (${formatPercent(params.advancePercent)}), que se descuenta de los estados de pago. ${retention}`, here);
        },
      },
      {
        id: 'plazo',
        label: '¿Cuántos meses dura la obra y con qué curva?',
        match: [['meses', 'dura'], ['plazo', 'obra'], ['curva'], ['cuantos', 'meses']],
        answer: () => (loaded ? say(`El flujo supone **${params.months} meses** de obra con curva **${CURVE_LABEL[params.curve].toLowerCase()}**. Se cambian en los parámetros de esta vista.`, here) : LOADING),
      },
    ],
  };
}

export function useFlujoView(projectId: string): ViewAgentContext {
  const { itemizado, currency, offer, missing } = useBudgetTotal(projectId);
  const { params } = useFlujoParams(projectId);
  const { amount, fromBudget } = flujoContractOf(offer, params);
  const loaded = !itemizado.isLoading && itemizado.error === null;
  return buildFlujoView({ projectId, plan: buildFlujo(amount, params, currency), params, currency, fromBudget, partial: fromBudget && missing > 0, loaded });
}
