import { paths } from '../../app/paths';
import { formatDay } from '../../gestion/dates';
import { formatMoney } from '../../itemizado/money';
import type { Overview } from '../../resumen/overview';
import { percentOf, type Bar } from '../../resumen/types';
import { useOverview } from '../../resumen/useOverview';
import type { AgentAction, ViewAgentContext } from '../viewAgent/types';
import { bullets, link, LOADING, plural, say } from './shared';

export type ResumenData = { projectId: string; overview: Overview | null };

const bar = (value: Bar) => `${value.done} de ${value.total} (${percentOf(value)} %)`;

function alertLinks(overview: Overview): AgentAction[] {
  const seen = new Set<string>();
  return overview.alerts
    .filter((alert) => !seen.has(alert.to) && seen.add(alert.to))
    .slice(0, 3)
    .map((alert) => link(`Ir: ${alert.text}`, alert.to));
}

export function buildResumenView({ projectId, overview }: ResumenData): ViewAgentContext {
  return {
    id: 'resumen',
    name: 'Resumen',
    projectId,
    questions: [
      {
        id: 'estado',
        label: 'Resume el estado del estudio',
        match: [['resume'], ['resumen'], ['estado', 'estudio'], ['como', 'vamos'], ['como', 'va'], ['avance']],
        answer: () => {
          if (!overview) return LOADING;
          const lines: string[] = [];
          const { medir, presupuestar, licitar } = overview;
          lines.push(medir ? `**Medir**: ${bar(medir.sheets)} de las hojas tienen mediciones.` : '**Medir**: todavía no hay hojas listas.');
          if (presupuestar) {
            const total = presupuestar.total ? `, costo directo ${formatMoney(presupuestar.total.amount, presupuestar.total.currency)}${presupuestar.total.partial ? ' (parcial)' : ''}` : '';
            lines.push(`**Presupuestar**: ${bar(presupuestar.priced)} de las partidas tienen precio${total}.`);
          } else lines.push('**Presupuestar**: todavía no hay partidas medidas.');
          if (licitar) {
            const parts = [licitar.tareas && `tareas entregadas ${bar(licitar.tareas)}`, licitar.cotizaciones && `ítems cotizados ${bar(licitar.cotizaciones)}`, licitar.aclaracionesAbiertas !== null && `${plural(licitar.aclaracionesAbiertas, 'aclaración abierta', 'aclaraciones abiertas')}`].filter(Boolean);
            lines.push(`**Licitar**: ${parts.join('; ')}.`);
          } else lines.push('**Licitar**: todavía no hay tareas, cotizaciones ni aclaraciones.');
          if (overview.entregables) lines.push(`**Entregables**: ${overview.entregables.listos} de ${overview.entregables.total} listos, ${overview.entregables.vencidos} vencidos.`);
          lines.push(overview.alertCount === 0 ? 'No hay alertas.' : `Hay **${plural(overview.alertCount, 'alerta', 'alertas')}** por atender.`);
          return say(bullets(lines, 8), ...alertLinks(overview));
        },
      },
      {
        id: 'alertas',
        label: '¿Qué alertas tengo?',
        match: [['alertas'], ['que', 'atender'], ['urgente'], ['problemas']],
        answer: () => {
          if (!overview) return LOADING;
          if (overview.alerts.length === 0) return say('No hay alertas: nada vencido, sin precio, sin respuesta ni con revisión nueva.');
          return say(`**${plural(overview.alerts.length, 'tipo de alerta', 'tipos de alerta')}**:\n\n${bullets(overview.alerts.map((alert) => alert.text))}`, ...alertLinks(overview));
        },
      },
      {
        id: 'proximo',
        label: '¿Qué fechas se acercan?',
        match: [['fechas', 'acercan'], ['fechas', 'pronto'], ['proximas'], ['que', 'viene'], ['vence', 'pronto'], ['proximos', 'plazos'], ['cierre']],
        answer: () => {
          if (!overview) return LOADING;
          if (overview.upcoming.length === 0) return say('No hay fechas ni tareas próximas: faltan las fechas clave en Gestión.', link('Ir a Gestión', paths.gestion(projectId)));
          return say(
            `**Lo próximo**:\n\n${bullets(overview.upcoming.map((item) => `${item.label}${item.who ? `, ${item.who}` : ''}: ${formatDay(item.day)}${item.overdue ? ' (vencida)' : ''}`))}`,
            link('Ir a Gestión', paths.gestion(projectId)),
          );
        },
      },
      {
        id: 'oferta',
        label: '¿Cuánto vale la oferta hoy?',
        match: [['cuanto', 'oferta'], ['oferta', 'hoy'], ['valor', 'oferta'], ['precio', 'oferta'], ['costo', 'directo']],
        answer: () => {
          if (!overview) return LOADING;
          const pres = overview.presupuestar;
          if (!pres?.total) return say('Todavía no hay costo directo: ninguna partida tiene a la vez cantidad medida y precio.', link('Ir al Itemizado', paths.itemizado(projectId)));
          const offer = pres.offer ? ` La oferta con utilidades e IVA es **${formatMoney(pres.offer.total, pres.offer.currency)}**${pres.offer.partial ? ' (parcial)' : ''}.` : '';
          return say(`El costo directo es **${formatMoney(pres.total.amount, pres.total.currency)}**${pres.total.partial ? ', parcial: faltan partidas por medir o por precio' : ''}.${offer}`, link('Ir al Presupuesto', paths.presupuesto(projectId)));
        },
      },
    ],
  };
}

export function useResumenView(projectId: string): ViewAgentContext {
  return buildResumenView({ projectId, overview: useOverview(projectId).overview });
}
