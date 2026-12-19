import { paths } from '../../app/paths';
import { computeGastos, GASTO_GROUPS, type GastoRow } from '../../gastos/model';
import { useGastos } from '../../gastos/store';
import { formatMoney, type Currency } from '../../itemizado/money';
import { usePrices } from '../../itemizado/prices';
import { summarize } from '../../itemizado/rows';
import { useItemizado } from '../../itemizado/useItemizado';
import { formatPercent } from '../../presupuesto/summary';
import type { ViewAgentContext } from '../viewAgent/types';
import { bullets, link, plural, say } from './shared';

export type GastosData = { projectId: string; rows: readonly GastoRow[]; directCost: number; currency: Currency };

export function buildGastosView({ projectId, rows, directCost, currency }: GastosData): ViewAgentContext {
  const here = link('Ir a Gastos generales', paths.gastos(projectId));
  const money = (value: number) => formatMoney(value, currency);
  const empty = say('Todavía no hay gastos generales detallados.', here);
  return {
    id: 'gastos',
    name: 'Gastos generales',
    projectId,
    questions: [
      {
        id: 'suma',
        label: '¿Cuánto suman los gastos generales?',
        match: [['cuanto', 'gastos'], ['suman', 'gastos'], ['total', 'gastos'], ['gastos', 'generales']],
        answer: () => {
          if (rows.length === 0) return empty;
          const totals = computeGastos(rows, directCost, currency);
          if (totals.priced === 0) return say('Ninguna fila tiene precio todavía, así que no hay total de gastos generales.', here);
          const share = totals.percent === null ? '' : `, el ${formatPercent(totals.percent)} del costo directo`;
          const partial = totals.partial ? ` Es **parcial**: ${plural(totals.count - totals.priced, 'fila no tiene', 'filas no tienen')} precio.` : '';
          return say(`Los gastos generales suman **${money(totals.total)}**${share}.${partial}`, here);
        },
      },
      {
        id: 'sin-precio',
        label: '¿Qué gastos no tienen precio?',
        match: [['gastos', 'precio'], ['sin', 'precio'], ['falta', 'precio'], ['ejemplo']],
        answer: () => {
          if (rows.length === 0) return empty;
          const open = rows.filter((row) => row.price === null);
          if (open.length === 0) return say('Todas las filas de gastos generales tienen precio.');
          return say(`**${plural(open.length, 'fila no tiene', 'filas no tienen')} precio** de ${rows.length}:\n\n${bullets(open.map((row) => row.name))}`, here);
        },
      },
      {
        id: 'grupo',
        label: '¿Qué grupo de gastos pesa más?',
        match: [['grupo', 'pesa'], ['que', 'grupo'], ['mayor', 'gasto'], ['pesa', 'mas']],
        answer: () => {
          if (rows.length === 0) return empty;
          const groups = computeGastos(rows, directCost, currency).byGroup.filter((group) => group.priced > 0).sort((a, b) => b.total - a.total);
          if (groups.length === 0) return say('Ningún grupo tiene filas con precio todavía.', here);
          const label = (id: string) => GASTO_GROUPS.find((group) => group.id === id)?.label ?? id;
          return say(`El grupo que más pesa es **${label(groups[0].group)}**: ${money(groups[0].total)}.\n\n${bullets(groups.map((group) => `${label(group.group)}: ${money(group.total)}`))}`, here);
        },
      },
    ],
  };
}

export function useGastosView(projectId: string): ViewAgentContext {
  const { state } = useGastos(projectId);
  const itemizado = useItemizado(projectId);
  const { prices, currency } = usePrices(projectId);
  return buildGastosView({ projectId, rows: state.rows, directCost: summarize(itemizado.rows, prices).directCost, currency });
}
