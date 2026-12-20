import { paths } from '../../app/paths';
import { isRunning, type Revision, type RevisionSummary, type SourceVersion } from '../../api/cubicacion';
import { useCubicacion, useCubicaciones, useCubicacionSources } from '../../cubicacion/queries';
import { formatItemQuantity, itemCode, REVISION_STATUS_LABEL } from '../../cubicacion/format';
import type { ViewAgentContext } from '../viewAgent/types';
import { bullets, link, LOADING, plural, say } from './shared';

export type CubicacionData = {
  projectId: string;
  revisions: readonly RevisionSummary[] | undefined;
  /** The revision on screen (or the latest), `undefined` while it loads. */
  revision: Revision | undefined;
  sources: readonly SourceVersion[] | undefined;
};

export function buildCubicacionView({ projectId, revisions, revision, sources }: CubicacionData): ViewAgentContext {
  const nueva = link('Nueva cubicación', paths.cubicacionNueva(projectId));
  return {
    id: 'cubicacion',
    name: 'Cubicación',
    projectId,
    questions: [
      {
        id: 'estado',
        label: '¿En qué va la cubicación?',
        match: [['en', 'que', 'va'], ['estado', 'cubicacion'], ['termino'], ['en', 'curso'], ['fallo']],
        answer: () => {
          if (!revisions) return LOADING;
          if (revisions.length === 0) return say('Todavía no hay cubicaciones en este proyecto.', nueva);
          const latest = revisions[0];
          const running = revisions.filter((entry) => isRunning(entry.status)).length;
          return say(
            `La última es la **revisión ${latest.revision_number}**: ${REVISION_STATUS_LABEL[latest.status].toLowerCase()}. ${running > 0 ? 'Hay una en curso.' : 'No hay ninguna en curso.'}`,
            link(`Ir a la revisión ${latest.revision_number}`, paths.cubicacionRevision(projectId, latest.id)),
          );
        },
      },
      {
        id: 'sin-medir',
        label: '¿Qué partidas quedaron estimadas o pendientes?',
        match: [['estimadas'], ['pendientes'], ['sin', 'medir'], ['supuestos'], ['revisar', 'partidas']],
        answer: () => {
          if (revisions && revisions.length === 0) return say('Todavía no hay cubicaciones en este proyecto.', nueva);
          if (!revision?.result) return LOADING;
          const open = revision.result.items.filter((item) => item.status === 'estimated' || item.status === 'pending' || item.status === 'partial');
          if (open.length === 0) return say('Todas las partidas de esta revisión están medidas o calculadas.');
          return say(
            `**${plural(open.length, 'partida', 'partidas')}** de la revisión ${revision.revision_number} no tienen medición directa:\n\n${bullets(open.map((item) => `${itemCode(item)} ${item.description}: ${formatItemQuantity(item)}`))}`,
          );
        },
      },
      {
        id: 'fuentes',
        label: '¿Qué fuentes puedo usar?',
        match: [['fuentes'], ['hojas', 'usar'], ['planos', 'listos'], ['que', 'archivos']],
        answer: () => {
          if (!sources) return LOADING;
          const ready = sources.filter((source) => source.status === 'ready');
          if (ready.length === 0) return say('La cubicación se hace con planos en PDF y este proyecto todavía no tiene ninguno. Súbelos en Hojas.', link('Ir a las hojas', paths.project(projectId)));
          return say(`**${plural(ready.length, 'fuente lista', 'fuentes listas')}** de ${sources.length}:\n\n${bullets(ready.map((source) => source.name))}`, nueva);
        },
      },
    ],
  };
}

export function useCubicacionView(projectId: string, revisionId: string | undefined): ViewAgentContext {
  const revisions = useCubicaciones(projectId).data;
  const sources = useCubicacionSources(projectId).data;
  const revision = useCubicacion(projectId, revisionId ?? revisions?.[0]?.id).data;
  return buildCubicacionView({ projectId, revisions, revision, sources });
}
