import { paths } from '../../app/paths';
import { alertasBoletas } from '../../boleta/alertas';
import { estaCerrada, nombreBoleta, vigencia } from '../../boleta/model';
import { diffDays, formatDay, relativeDay, todayDay, type Day } from '../../gestion/dates';
import { useGestion } from '../../gestion/store';
import { ESTADO_LABEL, type GestionState, type Tarea } from '../../gestion/types';
import type { AgentAction, ViewAgentContext } from '../viewAgent/types';
import { bullets, link, plural, say } from './shared';

export type GestionHandlers = { /** Opens the dialog «Nueva tarea» of the screen. */ agregarTarea?: () => void };

export type GestionData = { projectId: string; state: GestionState; today: Day };

const open = (tarea: Tarea): tarea is Tarea & { fecha: Day } => tarea.estado !== 'entregada' && tarea.fecha !== null;
const byFecha = (a: Tarea, b: Tarea) => (a.fecha ?? '').localeCompare(b.fecha ?? '');

function whoOf(tarea: Tarea, state: GestionState): string {
  return state.equipo.find((persona) => persona.id === tarea.responsableId)?.nombre ?? (tarea.area || 'sin responsable');
}

const taskLinks = (projectId: string, tareas: readonly Tarea[]): AgentAction[] => tareas.slice(0, 3).map((tarea) => link(`Ir a: ${tarea.titulo}`, paths.gestionTarea(projectId, tarea.id)));

export function buildGestionView({ projectId, state, today }: GestionData, handlers: GestionHandlers = {}): ViewAgentContext {
  const add: AgentAction[] = handlers.agregarTarea ? [{ kind: 'open', label: 'Agregar tarea', command: 'agregar-tarea' }] : [];
  const abiertas = state.tareas.filter(open).sort(byFecha);
  return {
    id: 'gestion',
    name: 'Gestión',
    projectId,
    commands: handlers.agregarTarea ? { 'agregar-tarea': handlers.agregarTarea } : undefined,
    questions: [
      {
        id: 'vencidas',
        label: '¿Qué tareas están vencidas y de quién son?',
        match: [['tareas', 'vencidas'], ['vencidas'], ['atrasadas'], ['de', 'quien'], ['quien', 'atrasado']],
        answer: () => {
          const late = abiertas.filter((tarea) => tarea.fecha < today);
          if (state.tareas.length === 0) return say('Todavía no hay tareas en este estudio.', ...add);
          if (late.length === 0) return say('No hay tareas vencidas: todo lo que tiene fecha está al día o entregado.');
          return say(
            `**${plural(late.length, 'tarea vencida', 'tareas vencidas')}**:\n\n${bullets(late.map((tarea) => `${tarea.titulo}, a cargo de ${whoOf(tarea, state)}: venció ${relativeDay(today, tarea.fecha)} (${formatDay(tarea.fecha)}), ${ESTADO_LABEL[tarea.estado].toLowerCase()}`))}`,
            ...taskLinks(projectId, late),
          );
        },
      },
      {
        id: 'falta-cierre',
        label: '¿Qué falta para el cierre?',
        match: [['falta', 'cierre'], ['antes', 'cierre'], ['para', 'cierre'], ['falta', 'entregar'], ['pendiente', 'cierre']],
        answer: () => {
          const { cierre } = state.fechas;
          const sinFecha = state.tareas.filter((tarea) => tarea.estado !== 'entregada' && tarea.fecha === null);
          const pending = [...abiertas, ...sinFecha];
          const head = cierre === null ? 'El estudio no tiene fecha de cierre.' : `El cierre es el **${formatDay(cierre)}** (${relativeDay(today, cierre)}).`;
          if (state.tareas.length === 0) return say(`${head} Todavía no hay tareas.`, ...add);
          if (pending.length === 0) return say(`${head} Todas las tareas están entregadas.`);
          const alertas = alertasBoletas(state.boletas, cierre, today).filter((alerta) => alerta.tone === 'danger');
          const boleta = alertas.length > 0 ? `\n\nOjo con las boletas:\n\n${bullets(alertas.map((alerta) => alerta.text), 3)}` : '';
          return say(`${head} Falta entregar **${plural(pending.length, 'tarea', 'tareas')}**:\n\n${bullets(pending.map((tarea) => `${tarea.titulo}, ${whoOf(tarea, state)}${tarea.fecha ? ` (${formatDay(tarea.fecha)})` : ' (sin fecha)'}`), 8)}${boleta}`, ...taskLinks(projectId, pending), ...add);
        },
      },
      {
        id: 'esta-semana',
        label: '¿Qué vence esta semana?',
        match: [['vence', 'semana'], ['vencen', 'semana'], ['proximos', 'dias'], ['esta', 'semana'], ['por', 'vencer']],
        answer: () => {
          const soon = abiertas.filter((tarea) => tarea.fecha >= today && diffDays(today, tarea.fecha) <= 7);
          if (soon.length === 0) return say('No hay tareas que venzan en los próximos 7 días.');
          return say(`**${plural(soon.length, 'tarea vence', 'tareas vencen')}** en los próximos 7 días:\n\n${bullets(soon.map((tarea) => `${tarea.titulo}, ${whoOf(tarea, state)}: ${relativeDay(today, tarea.fecha)} (${formatDay(tarea.fecha)})`))}`, ...taskLinks(projectId, soon));
        },
      },
      {
        id: 'carga',
        label: '¿Quién tiene más tareas abiertas?',
        match: [['quien', 'mas', 'tareas'], ['mas', 'cargado'], ['tiene', 'mas', 'tareas'], ['carga'], ['sobrecargado']],
        answer: () => {
          const open = state.tareas.filter((tarea) => tarea.estado !== 'entregada');
          if (open.length === 0) return say('No hay tareas abiertas.');
          const counts = new Map<string, number>();
          for (const tarea of open) counts.set(whoOf(tarea, state), (counts.get(whoOf(tarea, state)) ?? 0) + 1);
          const sorted = [...counts.entries()].sort((a, b) => b[1] - a[1]);
          return say(`**${sorted[0][0]}** tiene más tareas abiertas: ${sorted[0][1]} de ${open.length}.\n\n${bullets(sorted.map(([name, count]) => `${name}: ${count}`))}`);
        },
      },
      {
        id: 'boleta',
        label: '¿La boleta de garantía cumple la vigencia?',
        match: [['boleta'], ['garantia'], ['vigencia']],
        answer: () => {
          const boletas = state.boletas.filter((boleta) => !estaCerrada(boleta));
          if (boletas.length === 0) return say('No hay boletas de garantía registradas. Se agregan en «Boletas de garantía», en esta vista.');
          const lines = boletas.map((boleta) => {
            const check = vigencia(boleta, state.fechas.cierre);
            if (!check) return `${nombreBoleta(boleta)}: no puedo saberlo, faltan su vencimiento o la vigencia que piden las bases.`;
            return check.cumple
              ? `${nombreBoleta(boleta)}: cumple, vence el ${formatDay(check.vence)} y se pide hasta el ${formatDay(check.minima)}.`
              : `**${nombreBoleta(boleta)}: no cumple**, vence el ${formatDay(check.vence)} y se pide hasta el ${formatDay(check.minima)}.`;
          });
          return say(bullets(lines));
        },
      },
    ],
  };
}

export function useGestionView(projectId: string, handlers: GestionHandlers = {}): ViewAgentContext {
  const { state } = useGestion(projectId);
  return buildGestionView({ projectId, state, today: todayDay() }, handlers);
}
