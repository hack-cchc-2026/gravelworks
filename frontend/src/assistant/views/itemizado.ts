import { paths } from '../../app/paths';
import { formatMoney, type Currency } from '../../itemizado/money';
import type { Prices } from '../../itemizado/prices';
import { usePrices } from '../../itemizado/prices';
import { subtotalOf, summarize, type ItemRow } from '../../itemizado/rows';
import { useItemizado } from '../../itemizado/useItemizado';
import { formatQuantityValue } from '../../lib/quantities';
import { incidence, formatPercent, missingRows } from '../../presupuesto/summary';
import type { AgentQuestion, ViewAgentContext } from '../viewAgent/types';
import { bullets, link, LOADING, plural, say } from './shared';

export type ItemizadoData = { projectId: string; rows: readonly ItemRow[]; prices: Prices; currency: Currency; loaded: boolean };

const rowName = (row: ItemRow) => (row.quantityName === '' ? row.name : `${row.name} (${row.quantityName})`);
const rowQuantity = (row: ItemRow) => (row.value === null ? 'sin medir' : `${formatQuantityValue(row.value, row.uom)} ${row.uom}`);

/** The questions that Itemizado and Presupuesto share: what has no price, what the direct cost is and what weighs most. */
export function priceQuestions({ projectId, rows, prices, currency, loaded }: ItemizadoData): AgentQuestion[] {
  const money = (value: number) => formatMoney(value, currency);
  return [
    {
      id: 'sin-precio',
      label: '¿Qué partidas no tienen precio?',
      match: [['sin', 'precio'], ['falta', 'precio'], ['partidas', 'precio'], ['no', 'tienen', 'precio'], ['precio', 'falta']],
      answer: () => {
        if (!loaded) return LOADING;
        if (rows.length === 0) return say('Todavía no hay partidas medidas, así que no hay precios que pedir.', link('Ir a las hojas', paths.project(projectId)));
        const unpriced = rows.filter((row) => row.pending === null && prices[row.key] === undefined);
        const pending = rows.filter((row) => row.pending !== null);
        const parts: string[] = [];
        if (unpriced.length === 0) parts.push('Todas las partidas medidas tienen precio.');
        else parts.push(`**${plural(unpriced.length, 'partida medida no tiene precio', 'partidas medidas no tienen precio')}** de ${rows.length}:`, bullets(unpriced.map((row) => `${rowName(row)}: ${rowQuantity(row)}`)));
        if (pending.length > 0) parts.push(`Otras ${plural(pending.length, 'fila está', 'filas están')} pendientes de medición y no se pueden precificar todavía.`);
        return say(parts.join('\n\n'), link('Ir al Itemizado', paths.itemizado(projectId)));
      },
    },
    {
      id: 'costo-directo',
      label: '¿Cuál es el costo directo y cuánto es parcial?',
      match: [['costo', 'directo'], ['costo', 'parcial'], ['cuanto', 'cuesta'], ['total', 'parcial'], ['parcial']],
      answer: () => {
        if (!loaded) return LOADING;
        const summary = summarize(rows, prices);
        const missing = missingRows(summary);
        const contributing = rows.length - missing;
        if (contributing === 0) return say('Todavía no hay costo directo: ninguna fila tiene a la vez cantidad medida y precio.');
        const gaps: string[] = [];
        if (summary.pendingRows > 0) gaps.push(plural(summary.pendingRows, 'fila pendiente de medición', 'filas pendientes de medición'));
        if (summary.unpricedRows > 0) gaps.push(plural(summary.unpricedRows, 'fila sin precio', 'filas sin precio'));
        const text =
          missing === 0
            ? `El costo directo es **${money(summary.directCost)}** y está completo: las ${rows.length} filas tienen cantidad y precio.`
            : `El costo directo es **${money(summary.directCost)}**, pero es **parcial**: no incluye ${gaps.join(' ni ')}. Suma ${contributing} de ${rows.length} filas.`;
        return say(text, link('Ir al Itemizado', paths.itemizado(projectId)));
      },
    },
    {
      id: 'partida-que-pesa',
      label: '¿Qué partida pesa más en el total?',
      match: [['pesa', 'mas'], ['partida', 'pesa'], ['mayor', 'partida'], ['mas', 'cara'], ['mas', 'cuesta'], ['incidencia']],
      answer: () => {
        if (!loaded) return LOADING;
        const { directCost } = summarize(rows, prices);
        const priced = rows
          .map((row) => ({ row, subtotal: subtotalOf(row, prices) }))
          .filter((entry): entry is { row: ItemRow; subtotal: number } => entry.subtotal !== null)
          .sort((a, b) => b.subtotal - a.subtotal);
        if (priced.length === 0) return say('Todavía no hay filas con cantidad y precio: no puedo decir cuál pesa más.');
        const top = priced[0];
        const share = incidence(top.subtotal, directCost);
        const list = priced.slice(0, 3).map((entry) => `${rowName(entry.row)}: ${money(entry.subtotal)}${incidence(entry.subtotal, directCost) === null ? '' : ` (${formatPercent(incidence(entry.subtotal, directCost) as number)})`}`);
        const partial = missingRows(summarize(rows, prices)) > 0 ? ' Calculado sobre el costo directo parcial.' : '';
        return say(
          `La partida que más pesa es **${rowName(top.row)}**: ${money(top.subtotal)}${share === null ? '' : `, el ${formatPercent(share)} del costo directo`}.${partial}\n\n${bullets(list, 3)}`,
          ...(top.row.sheets[0] ? [link(`Ver la medición en ${top.row.sheets[0].name}`, paths.pageEvidence(projectId, top.row.sheets[0].id, top.row.conditionId))] : []),
        );
      },
    },
  ];
}

export function pendingQuestion({ projectId, rows, loaded }: Pick<ItemizadoData, 'projectId' | 'rows' | 'loaded'>): AgentQuestion {
  return {
    id: 'pendientes-medicion',
    label: '¿Qué filas faltan por medir?',
    match: [['faltan', 'medir'], ['pendientes', 'medicion'], ['sin', 'medir'], ['no', 'medidas'], ['filas', 'pendientes']],
    answer: () => {
      if (!loaded) return LOADING;
      const pending = rows.filter((row) => row.pending !== null);
      if (pending.length === 0) return say('No hay filas pendientes de medición: todas tienen cantidad.');
      return say(`**${plural(pending.length, 'fila pendiente', 'filas pendientes')}** de medición:\n\n${bullets(pending.map((row) => `${rowName(row)}: ${row.pending}`))}`, link('Ver los pendientes', paths.pendientes(projectId)));
    },
  };
}

/** The agent of Itemizado, from the rows and prices the screen shows. Pure: tests give it the data. */
export function buildItemizadoView(data: ItemizadoData): ViewAgentContext {
  return { id: 'itemizado', name: 'Itemizado', projectId: data.projectId, questions: [...priceQuestions(data), pendingQuestion(data)] };
}

export function useItemizadoView(projectId: string): ViewAgentContext {
  const itemizado = useItemizado(projectId);
  const { prices, currency } = usePrices(projectId);
  return buildItemizadoView({ projectId, rows: itemizado.rows, prices, currency, loaded: itemizado.isReady });
}
