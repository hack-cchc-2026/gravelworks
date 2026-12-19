import { paths } from '../../app/paths';
import { useMemo } from 'react';
import { answersByQuery } from '../../pendientes/aclaraciones/answers';
import { useAclaraciones } from '../../pendientes/aclaraciones/store';
import { buildList, type Consulta, type PendientesList } from '../../pendientes/list';
import { usePendientesState } from '../../pendientes/store';
import { usePendientes } from '../../pendientes/usePendientes';
import type { AgentAction, ViewAgentContext } from '../viewAgent/types';
import { bullets, link, LOADING, plural, say } from './shared';

export type PendientesData = { projectId: string; list: PendientesList; hasSheets: boolean; loaded: boolean };

const KIND_LABEL: Record<Consulta['kind'], string> = {
  'sin-escala': 'hoja sin escala',
  error: 'hoja con error',
  'no-medida': 'sin medir',
  'sin-medicion': 'sin medición',
  propia: 'consulta propia',
};

export function buildPendientesView({ projectId, list, hasSheets, loaded }: PendientesData): ViewAgentContext {
  const here = link('Ir a Pendientes', paths.pendientes(projectId));
  const sheetLinks = (consultas: readonly Consulta[]): AgentAction[] => {
    const pages = new Map<string, string>();
    for (const consulta of consultas) for (const target of consulta.targets) if (target.pageId !== null) pages.set(target.pageId, target.pageName ?? 'la hoja');
    return [...pages.entries()].slice(0, 3).map(([pageId, name]) => link(`Abrir ${name}`, paths.page(projectId, pageId)));
  };
  const noSheets = say('Todavía no hay hojas en el proyecto, así que no hay consultas por detectar.');

  return {
    id: 'pendientes',
    name: 'Pendientes',
    projectId,
    questions: [
      {
        id: 'sin-respuesta',
        label: '¿Qué consultas siguen sin respuesta?',
        match: [['consultas', 'sin', 'respuesta'], ['sin', 'respuesta'], ['sin', 'responder'], ['consultas', 'abiertas'], ['falta', 'responder'], ['aclaraciones']],
        answer: () => {
          if (!loaded) return LOADING;
          if (!hasSheets) return noSheets;
          const open = list.active.filter((consulta) => consulta.answeredBy.length === 0);
          if (open.length === 0) return say(list.active.length === 0 ? 'No hay consultas pendientes.' : 'Todas las consultas pendientes ya tienen una aclaración del mandante.');
          return say(`**${plural(open.length, 'consulta sigue', 'consultas siguen')} sin respuesta**:\n\n${bullets(open.map((consulta) => `${consulta.title}: ${consulta.reason.toLowerCase() || KIND_LABEL[consulta.kind]}`), 8)}`, here, ...sheetLinks(open));
        },
      },
      {
        id: 'por-tipo',
        label: '¿Cuántas consultas hay de cada tipo?',
        match: [['consultas', 'tipo'], ['cuantas', 'consultas'], ['cuantos', 'pendientes'], ['por', 'tipo']],
        answer: () => {
          if (!loaded) return LOADING;
          if (!hasSheets) return noSheets;
          if (list.active.length === 0) return say('No hay consultas pendientes.');
          const counts = new Map<string, number>();
          for (const consulta of list.active) counts.set(KIND_LABEL[consulta.kind], (counts.get(KIND_LABEL[consulta.kind]) ?? 0) + 1);
          return say(`Hay **${plural(list.active.length, 'consulta pendiente', 'consultas pendientes')}** (${list.resolved.length} resueltas):\n\n${bullets([...counts.entries()].map(([kind, count]) => `${kind}: ${count}`))}`, here);
        },
      },
      {
        id: 'con-respuesta',
        label: '¿Qué consultas ya respondió el mandante?',
        match: [['ya', 'respondio'], ['consultas', 'respondidas'], ['respuesta', 'mandante'], ['respondidas']],
        answer: () => {
          if (!loaded) return LOADING;
          const answered = [...list.active, ...list.resolved].filter((consulta) => consulta.answeredBy.length > 0);
          if (answered.length === 0) return say('Ninguna consulta tiene todavía una aclaración del mandante.', here);
          return say(`**${plural(answered.length, 'consulta tiene', 'consultas tienen')} aclaración**:\n\n${bullets(answered.map((consulta) => `${consulta.title}: ${consulta.answeredBy.map((answer) => answer.reference).join(', ')}`))}`, here);
        },
      },
      {
        id: 'sin-escala',
        label: '¿Qué hojas no tienen escala?',
        match: [['hojas', 'escala'], ['sin', 'escala'], ['falta', 'escala'], ['fijar', 'escala']],
        answer: () => {
          if (!loaded) return LOADING;
          const sin = list.active.filter((consulta) => consulta.kind === 'sin-escala');
          if (sin.length === 0) return say(hasSheets ? 'Ninguna hoja está esperando escala.' : 'Todavía no hay hojas en el proyecto.');
          return say(`**${plural(sin.length, 'hoja sin escala', 'hojas sin escala')}**:\n\n${bullets(sin.map((consulta) => consulta.title))}`, ...sheetLinks(sin));
        },
      },
    ],
  };
}

export function usePendientesView(projectId: string): ViewAgentContext {
  const data = usePendientes(projectId);
  const saved = usePendientesState(projectId);
  const aclaraciones = useAclaraciones(projectId);
  const answers = useMemo(() => answersByQuery(aclaraciones.items), [aclaraciones.items]);
  const list = buildList(data.pendientes, saved, answers);
  return buildPendientesView({ projectId, list, hasSheets: data.hasSheets, loaded: !data.isLoading && data.error === null });
}
