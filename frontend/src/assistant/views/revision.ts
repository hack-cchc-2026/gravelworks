import { paths } from '../../app/paths';
import { enlaceDe } from '../../revision/enlaces';
import type { Revision } from '../../revision/engine';
import type { Supuestos } from '../../revision/preguntas';
import { GRAVEDAD_LABEL, MODULO_LABEL, type Hallazgo } from '../../revision/types';
import { useRevision } from '../../revision/useRevision';
import { diffDays, todayDay, type Day } from '../../resumen/days';
import { formatDay } from '../../gestion/dates';
import type { AgentAction, ViewAgentContext } from '../viewAgent/types';
import { bullets, link, LOADING, plural, say } from './shared';

export type RevisionData = {
  projectId: string;
  /** `null` until the review is built. */
  revision: Revision | null;
  supuestos: Supuestos | null;
  /** Close of the tender as Gestión has it, or `null`. */
  cierre: Day | null;
  today: Day;
};

const ORDER = { alta: 0, media: 1, baja: 2 } as const;
const bySeverity = (a: Hallazgo, b: Hallazgo) => ORDER[a.gravedad] - ORDER[b.gravedad];

export function buildRevisionView({ projectId, revision, supuestos, cierre, today }: RevisionData): ViewAgentContext {
  const here = link('Ir a Revisión', paths.revision(projectId));
  const links = (found: readonly Hallazgo[]): AgentAction[] => found.slice(0, 2).map((item) => link(`Ir a: ${item.titulo}`, enlaceDe(projectId, item)));
  return {
    id: 'revision',
    name: 'Revisión',
    projectId,
    questions: [
      {
        id: 'que-no-cuadra',
        label: '¿Qué no cuadra en el proyecto?',
        match: [['no', 'cuadra'], ['inconsistencias'], ['inconsistencia'], ['errores'], ['que', 'esta', 'mal'], ['hallazgos']],
        answer: () => {
          if (revision === null) return LOADING;
          const found = [...revision.inconsistencias].sort(bySeverity);
          if (found.length === 0) return say('No encontré inconsistencias con los datos que hay hoy: las partidas, los materiales, las hojas y las fechas son coherentes entre sí.', here);
          return say(
            `**${plural(found.length, 'inconsistencia', 'inconsistencias')}**, las más graves primero:\n\n${bullets(found.map((item) => `${GRAVEDAD_LABEL[item.gravedad]}: ${item.titulo} (${MODULO_LABEL[item.origen.modulo]})`))}`,
            ...links(found),
          );
        },
      },
      {
        id: 'graves',
        label: '¿Cuáles son de gravedad alta?',
        match: [['gravedad', 'alta'], ['mas', 'graves'], ['graves'], ['urgente'], ['importantes']],
        answer: () => {
          if (revision === null) return LOADING;
          const high = revision.inconsistencias.filter((item) => item.gravedad === 'alta');
          if (high.length === 0) return say('No hay hallazgos de gravedad alta.', here);
          return say(`**${plural(high.length, 'hallazgo de gravedad alta', 'hallazgos de gravedad alta')}**:\n\n${bullets(high.map((item) => `${item.titulo}: ${item.detalle}`))}`, ...links(high));
        },
      },
      {
        id: 'supuestos-abiertos',
        label: '¿Cuántos supuestos siguen abiertos?',
        match: [['supuestos'], ['supuesto'], ['abiertos'], ['preguntas', 'mandante'], ['antes', 'cierre']],
        answer: () => {
          if (supuestos === null) return LOADING;
          const { abiertos, preguntados, resueltos } = supuestos.cuenta;
          const close = cierre !== null ? ` El cierre es el ${formatDay(cierre)}, ${diffDays(today, cierre) >= 0 ? `en ${plural(diffDays(today, cierre), 'día', 'días')}` : 'y ya pasó'}.` : '';
          if (abiertos === 0) return say(`No quedan supuestos abiertos: ${resueltos} resueltos.${close}`, here);
          return say(`**${plural(abiertos, 'supuesto abierto', 'supuestos abiertos')}**: ${preguntados} ya son consultas en Pendientes y ${abiertos - preguntados} nadie las ha preguntado. ${resueltos} están resueltos.${close}`, here);
        },
      },
      {
        id: 'por-modulo',
        label: '¿En qué módulo hay más hallazgos?',
        match: [['que', 'modulo'], ['por', 'modulo'], ['donde', 'hay', 'mas'], ['modulo']],
        answer: () => {
          if (revision === null) return LOADING;
          const counts = new Map<string, number>();
          for (const item of revision.inconsistencias) counts.set(item.origen.modulo, (counts.get(item.origen.modulo) ?? 0) + 1);
          if (counts.size === 0) return say('No hay hallazgos en ningún módulo.', here);
          const ranked = [...counts.entries()].sort((a, b) => b[1] - a[1]);
          return say(`**${MODULO_LABEL[ranked[0][0] as keyof typeof MODULO_LABEL]}** concentra más hallazgos.\n\n${bullets(ranked.map(([modulo, n]) => `${MODULO_LABEL[modulo as keyof typeof MODULO_LABEL]}: ${n}`))}`, here);
        },
      },
    ],
  };
}

export function useRevisionView(projectId: string): ViewAgentContext {
  const { revision, supuestos, cierre } = useRevision(projectId);
  return buildRevisionView({ projectId, revision, supuestos, cierre, today: todayDay() });
}
