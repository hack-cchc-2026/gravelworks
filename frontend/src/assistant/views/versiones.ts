import { usePages } from '../../api/queries';
import type { Page } from '../../api/types';
import { paths } from '../../app/paths';
import { sheetCode } from '../../comparar/pairs';
import { useSupersededPages } from '../../comparar/superseded';
import { sheetsWithNewRevision } from '../../resumen/revisions';
import type { ViewAgentContext } from '../viewAgent/types';
import { bullets, link, LOADING, plural, say } from './shared';

export type VersionesData = { projectId: string; pages: readonly Page[] | undefined; superseded: readonly string[] };

export function buildVersionesView({ projectId, pages, superseded }: VersionesData): ViewAgentContext {
  const here = link('Ir a Versiones', paths.versiones(projectId));
  const ready = (pages ?? []).filter((page) => page.status === 'ready');
  return {
    id: 'versiones',
    name: 'Versiones',
    projectId,
    questions: [
      {
        id: 'revision-nueva',
        label: '¿Qué hojas tienen una revisión nueva?',
        match: [['revision', 'nueva'], ['hojas', 'revision'], ['hay', 'revisiones'], ['sin', 'marcar'], ['desactualizadas']],
        answer: () => {
          if (!pages) return LOADING;
          const old = sheetsWithNewRevision(ready, superseded);
          if (old.length === 0) return say('No hay hojas desactualizadas: todo lo que tiene revisión nueva ya está marcado como reemplazado.');
          return say(`**${plural(old.length, 'hoja tiene', 'hojas tienen')} una revisión más nueva** y sigue sumando a las cantidades:\n\n${bullets(old.map((page) => page.name))}\n\nMárcalas como reemplazadas para que no cuenten dos veces.`, here);
        },
      },
      {
        id: 'reemplazadas',
        label: '¿Qué hojas ya están reemplazadas?',
        match: [['hojas', 'reemplazadas'], ['ya', 'reemplazadas'], ['reemplazadas']],
        answer: () => {
          if (!pages) return LOADING;
          const replaced = ready.filter((page) => superseded.includes(page.id));
          if (replaced.length === 0) return say('Ninguna hoja está marcada como reemplazada.', here);
          return say(`**${plural(replaced.length, 'hoja reemplazada', 'hojas reemplazadas')}**, que ya no suman a las cantidades:\n\n${bullets(replaced.map((page) => page.name))}`, here);
        },
      },
      {
        id: 'revisiones-por-hoja',
        label: '¿Cuántas revisiones hay de cada hoja?',
        match: [['cuantas', 'revisiones'], ['revisiones', 'hoja'], ['versiones', 'hoja'], ['cuantas', 'versiones']],
        answer: () => {
          if (!pages) return LOADING;
          const groups = new Map<string, string[]>();
          for (const page of ready) {
            const code = sheetCode(page.name);
            if (code !== '') groups.set(code, [...(groups.get(code) ?? []), page.name]);
          }
          const many = [...groups.entries()].filter(([, names]) => names.length > 1);
          if (many.length === 0) return say(`Las ${ready.length} hojas listas tienen una sola versión cada una.`);
          return say(`**${plural(many.length, 'hoja tiene', 'hojas tienen')} más de una versión**:\n\n${bullets(many.map(([code, names]) => `${code}: ${names.join(', ')}`))}`, here);
        },
      },
    ],
  };
}

export function useVersionesView(projectId: string): ViewAgentContext {
  const pages = usePages(projectId);
  return buildVersionesView({ projectId, pages: pages.data, superseded: useSupersededPages(projectId).ids });
}
