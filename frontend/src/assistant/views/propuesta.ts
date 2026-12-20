import { paths } from '../../app/paths';
import type { ItemOut } from '../../api/estudio';
import { valuationGap, VALUATION_GAP_LABEL, type BudgetOut } from '../../api/propuesta';
import { formatMoney } from '../../propuesta/format';
import { useBudget, useItems } from '../../propuesta/queries';
import type { ViewAgentContext } from '../viewAgent/types';
import { bullets, link, LOADING, plural, say } from './shared';

export type PropuestaData = {
  projectId: string;
  /** `null` while no budget was saved, `undefined` while it loads. */
  budget: BudgetOut | null | undefined;
  items: readonly ItemOut[] | undefined;
};

export function buildPropuestaView({ projectId, budget, items }: PropuestaData): ViewAgentContext {
  const noBudget = say('Todavía no hay presupuesto del estudio. Créalo en esta vista con su moneda y sus porcentajes.');
  return {
    id: 'propuesta',
    name: 'Propuesta',
    projectId,
    questions: [
      {
        id: 'total',
        label: '¿Cuánto suma la propuesta?',
        match: [['cuanto', 'suma'], ['total'], ['costo', 'directo'], ['neto']],
        answer: () => {
          if (budget === undefined) return LOADING;
          if (budget === null) return noBudget;
          if (budget.total === null) return say('Todavía no hay partidas valorizadas: el total se ve cuando al menos una tiene cantidad aprobada, inclusión y PU.');
          return say(`Costo directo **${formatMoney(budget.direct_cost, budget.currency)}**, neto ${formatMoney(budget.net, budget.currency)} y total **${formatMoney(budget.total, budget.currency)}**.`);
        },
      },
      {
        id: 'falta',
        label: '¿Qué falta para cerrar la oferta?',
        match: [['falta'], ['cerrar', 'oferta'], ['pendientes'], ['bloque']],
        answer: () => {
          if (budget === undefined) return LOADING;
          if (budget === null) return noBudget;
          const open = budget.items.flatMap((row) => {
            const gap = valuationGap(row, budget);
            return gap && gap !== 'excluded' ? [`${row.item.code} ${row.item.description}: ${VALUATION_GAP_LABEL[gap].toLowerCase()}`] : [];
          });
          if (open.length === 0) return say('Todas las partidas están decididas y valorizadas: la oferta se puede cerrar.');
          return say(`Quedan **${plural(open.length, 'partida', 'partidas')}** por resolver:\n\n${bullets(open)}`, link('Ir a la cubicación', paths.cubicacion(projectId)));
        },
      },
      {
        id: 'sin-cantidad',
        label: '¿Qué partidas no tienen cantidad?',
        match: [['sin', 'cantidad'], ['pendiente'], ['no', 'medidas']],
        answer: () => {
          if (!items) return LOADING;
          const pending = items.filter((item) => item.review.quantity === null);
          if (pending.length === 0) return say('Todas las partidas del estudio tienen cantidad.');
          return say(`**${plural(pending.length, 'partida', 'partidas')}** de ${items.length} siguen sin cantidad:\n\n${bullets(pending.map((item) => `${item.code} ${item.description}`))}`);
        },
      },
    ],
  };
}

export function usePropuestaView(projectId: string): ViewAgentContext {
  return buildPropuestaView({ projectId, budget: useBudget(projectId).data, items: useItems(projectId).data });
}
