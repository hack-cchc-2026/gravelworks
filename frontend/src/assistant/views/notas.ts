import { paths } from '../../app/paths';
import { isComplete, notasProgress, NOTA_SECTIONS, type Nota } from '../../notas/model';
import { useNotas } from '../../notas/store';
import type { ViewAgentContext } from '../viewAgent/types';
import { bullets, link, plural, say } from './shared';

export type NotasData = { projectId: string; items: readonly Nota[] };

export function buildNotasView({ projectId, items }: NotasData): ViewAgentContext {
  const here = link('Ir a Notas', paths.notas(projectId));
  const empty = say('Todavía no hay notas de la oferta. Se cargan desde la plantilla en esta vista.', here);
  const sectionOf = (nota: Nota) => NOTA_SECTIONS.find((section) => section.id === nota.section)?.label ?? nota.section;
  return {
    id: 'notas',
    name: 'Notas',
    projectId,
    questions: [
      {
        id: 'por-completar',
        label: '¿Qué notas faltan por completar?',
        match: [['notas', 'completar'], ['faltan', 'notas'], ['notas', 'incompletas'], ['campos', 'llenar']],
        answer: () => {
          if (items.length === 0) return empty;
          const open = items.filter((nota) => !isComplete(nota));
          if (open.length === 0) return say('Todas las notas están completas.');
          return say(`**${plural(open.length, 'nota falta', 'notas faltan')} completar** (tienen un dato entre corchetes o están vacías):\n\n${bullets(open.map((nota) => `${nota.title} (${sectionOf(nota)})`))}`, here);
        },
      },
      {
        id: 'avance',
        label: '¿Cuántas notas están completas?',
        match: [['cuantas', 'notas'], ['notas', 'completas'], ['avance', 'notas']],
        answer: () => {
          if (items.length === 0) return empty;
          const progress = notasProgress(items);
          return say(`**${progress.complete} de ${progress.total}** notas de la plantilla están completas. Además hay ${plural(progress.own, 'nota propia', 'notas propias')}.`, here);
        },
      },
      {
        id: 'propias',
        label: '¿Qué notas escribí yo?',
        match: [['notas', 'propias'], ['escribi', 'notas'], ['notas', 'mias']],
        answer: () => {
          if (items.length === 0) return empty;
          const own = items.filter((nota) => !nota.fromTemplate);
          if (own.length === 0) return say('Todas las notas vienen de la plantilla: no hay notas propias.');
          return say(`**${plural(own.length, 'nota propia', 'notas propias')}**:\n\n${bullets(own.map((nota) => `${nota.title} (${sectionOf(nota)})`))}`, here);
        },
      },
    ],
  };
}

export function useNotasView(projectId: string): ViewAgentContext {
  return buildNotasView({ projectId, items: useNotas(projectId).state.items });
}
