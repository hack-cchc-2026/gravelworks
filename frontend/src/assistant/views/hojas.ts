import { paths } from '../../app/paths';
import type { Page } from '../../api/types';
import { usePages } from '../../api/queries';
import type { AgentQuestion, ViewAgentContext } from '../viewAgent/types';
import { bullets, link, LOADING, plural, say } from './shared';

export type HojasData = { projectId: string; pages: readonly Page[] | undefined };

/** «¿Qué hojas no tienen escala?»: the question of the sheets, shared by the list of sheets and the editor. */
export function scaleQuestion({ projectId, pages }: HojasData): AgentQuestion {
  return {
    id: 'sin-escala',
    label: '¿Qué hojas no tienen escala?',
    match: [['hojas', 'escala'], ['sin', 'escala'], ['falta', 'escala'], ['fijar', 'escala'], ['planos', 'escala']],
    answer: () => {
      if (!pages) return LOADING;
      const ready = pages.filter((page) => page.status === 'ready');
      if (ready.length === 0) return say('Todavía no hay hojas listas en el proyecto.', link('Ir a las hojas', paths.project(projectId)));
      const sin = ready.filter((page) => page.scale === null);
      if (sin.length === 0) return say(`Las ${ready.length} hojas listas tienen escala.`);
      return say(
        `**${plural(sin.length, 'hoja no tiene escala', 'hojas no tienen escala')}** de ${ready.length}:\n\n${bullets(sin.map((page) => page.name))}\n\nSin escala no se puede medir ni levantar en 3D.`,
        ...sin.slice(0, 3).map((page) => link(`Abrir ${page.name}`, paths.page(projectId, page.id))),
      );
    },
  };
}

export function buildHojasView({ projectId, pages }: HojasData): ViewAgentContext {
  return {
    id: 'hojas',
    name: 'Hojas',
    projectId,
    questions: [
      scaleQuestion({ projectId, pages }),
      {
        id: 'estado',
        label: '¿En qué estado están las hojas?',
        match: [['estado', 'hojas'], ['cuantas', 'hojas'], ['hojas', 'listas'], ['procesando'], ['subidas']],
        answer: () => {
          if (!pages) return LOADING;
          if (pages.length === 0) return say('Todavía no hay hojas: sube los planos desde «Subir archivos».');
          const count = (status: Page['status']) => pages.filter((page) => page.status === status).length;
          return say(`Hay **${plural(pages.length, 'hoja', 'hojas')}**: ${count('ready')} listas, ${count('pending')} procesando y ${count('failed')} con error.`);
        },
      },
      {
        id: 'con-error',
        label: '¿Qué hojas tienen error?',
        match: [['hojas', 'error'], ['con', 'error'], ['fallaron'], ['no', 'procesaron']],
        answer: () => {
          if (!pages) return LOADING;
          const failed = pages.filter((page) => page.status === 'failed');
          if (failed.length === 0) return say('Ninguna hoja tiene error.');
          return say(`**${plural(failed.length, 'hoja con error', 'hojas con error')}**:\n\n${bullets(failed.map((page) => page.name))}\n\nVuelve a subir el archivo de esas hojas.`);
        },
      },
    ],
  };
}

export function useHojasView(projectId: string): ViewAgentContext {
  return buildHojasView({ projectId, pages: usePages(projectId).data });
}
