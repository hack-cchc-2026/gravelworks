import { useQuery } from '@tanstack/react-query';
import { usePages } from '../../api/queries';
import { useApi } from '../../api/context';
import { queryKeys } from '../../api/queries';
import type { Condition, Page, TakeoffResponse } from '../../api/types';
import { paths } from '../../app/paths';
import type { ViewAgentContext } from '../viewAgent/types';
import { scaleQuestion } from './hojas';
import { bullets, link, LOADING, plural, say } from './shared';

export type EditorData = {
  projectId: string;
  pages: readonly Page[] | undefined;
  page: Page | undefined;
  takeoff: TakeoffResponse | undefined;
  conditions: readonly Condition[] | undefined;
};

export function buildEditorView({ projectId, pages, page, takeoff, conditions }: EditorData): ViewAgentContext {
  const measuredIds = (): Map<string, number> => {
    const counts = new Map<string, number>();
    for (const shape of takeoff?.shapes ?? []) counts.set(shape.condition_id, (counts.get(shape.condition_id) ?? 0) + 1);
    return counts;
  };
  return {
    id: 'editor',
    name: 'Editor',
    place: 'el editor',
    subject: 'esta hoja',
    projectId,
    questions: [
      scaleQuestion({ projectId, pages }),
      {
        id: 'esta-hoja',
        label: '¿Esta hoja tiene escala?',
        match: [['esta', 'hoja', 'escala'], ['hoja', 'tiene', 'escala'], ['escala', 'actual'], ['que', 'escala']],
        answer: () => {
          if (!page) return LOADING;
          if (page.scale === null) return say(`**${page.name}** no tiene escala. Fíjala con la herramienta de escala para poder medir.`);
          return say(`**${page.name}** tiene escala (${page.scale.source === 'preset' ? 'preestablecida' : 'personalizada'}).`);
        },
      },
      {
        id: 'medido',
        label: '¿Qué partidas se midieron en esta hoja?',
        match: [['partidas', 'medidas'], ['que', 'medi'], ['medido', 'hoja'], ['mediciones', 'hoja'], ['resumen', 'hoja']],
        answer: () => {
          if (!takeoff || !conditions) return LOADING;
          const counts = measuredIds();
          if (counts.size === 0) return say(`En ${page?.name ?? 'esta hoja'} todavía no hay mediciones.`);
          const lines = conditions.filter((condition) => counts.has(condition.id)).map((condition) => `${condition.name}: ${plural(counts.get(condition.id) ?? 0, 'medición', 'mediciones')}`);
          return say(`En ${page?.name ?? 'esta hoja'} hay **${plural(takeoff.shapes.length, 'medición', 'mediciones')}** en ${plural(lines.length, 'partida', 'partidas')}:\n\n${bullets(lines)}`);
        },
      },
      {
        id: 'sin-medir',
        label: '¿Qué partidas no tienen mediciones en esta hoja?',
        match: [['partidas', 'sin', 'medir'], ['faltan', 'medir'], ['sin', 'mediciones'], ['no', 'tienen', 'mediciones']],
        answer: () => {
          if (!takeoff || !conditions) return LOADING;
          if (conditions.length === 0) return say('El proyecto todavía no tiene partidas: créalas en el panel de la izquierda.');
          const counts = measuredIds();
          const missing = conditions.filter((condition) => !counts.has(condition.id));
          if (missing.length === 0) return say('Todas las partidas tienen al menos una medición en esta hoja.');
          return say(`**${plural(missing.length, 'partida sin mediciones', 'partidas sin mediciones')}** en esta hoja:\n\n${bullets(missing.map((condition) => condition.name))}\n\nQue una partida no esté acá puede ser normal: no todas aparecen en todas las hojas.`, link('Ver los pendientes del proyecto', paths.pendientes(projectId)));
        },
      },
    ],
  };
}

export function useEditorView(projectId: string, pageId: string): ViewAgentContext {
  const api = useApi();
  const pages = usePages(projectId);
  const page = useQuery({ queryKey: queryKeys.page(pageId), queryFn: () => api.getPage(pageId), enabled: pageId !== '' });
  const takeoff = useQuery({ queryKey: queryKeys.takeoff(pageId), queryFn: () => api.getTakeoff(pageId), enabled: pageId !== '' });
  const conditions = useQuery({ queryKey: queryKeys.conditions(projectId), queryFn: () => api.listConditions(projectId) });
  return buildEditorView({ projectId, pages: pages.data, page: page.data, takeoff: takeoff.data, conditions: conditions.data });
}
