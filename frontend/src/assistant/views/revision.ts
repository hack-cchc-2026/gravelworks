import { paths } from '../../app/paths';
import { GRAVEDAD_LABEL, MODULO_LABEL, type Hallazgo } from '../../revision/types';
import type { Revision } from '../../revision/engine';
import type { Supuestos } from '../../revision/preguntas';
import type { ViewAgentContext } from '../viewAgent/types';
import { bullets, link, LOADING, plural, say } from './shared';

export type RevisionData = {
  projectId: string;
  /** `null` while the modules load. */
  revision: Revision | null;
  supuestos: Supuestos | null;
};

const linea = (item: Hallazgo) => `${GRAVEDAD_LABEL[item.gravedad]} · ${MODULO_LABEL[item.origen.modulo]}: ${item.titulo}`;

/** The agent of Revisión: the Revisor técnico, that answers from the findings the screen shows. */
export function buildRevisionView({ projectId, revision, supuestos }: RevisionData): ViewAgentContext {
  const here = link('Ir a Revisión', paths.revision(projectId));
  return {
    id: 'revision',
    name: 'Revisión',
    projectId,
    questions: [
      {
        id: 'graves',
        label: '¿Qué inconsistencias son más graves?',
        match: [['inconsistencias'], ['graves'], ['grave'], ['no', 'cuadra'], ['errores']],
        answer: () => {
          if (!revision) return LOADING;
          const items = revision.inconsistencias;
          if (items.length === 0) return say('No encontré inconsistencias entre los módulos del proyecto.', here);
          const altas = items.filter((item) => item.gravedad === 'alta').length;
          return say(
            `Hay **${plural(items.length, 'inconsistencia', 'inconsistencias')}**, ${plural(altas, 'de gravedad alta', 'de gravedad alta')}. Las primeras:\n\n${bullets(items.map(linea), 5)}`,
            here,
          );
        },
      },
      {
        id: 'supuestos',
        label: '¿Qué está suponiendo la app sin confirmar?',
        match: [['supuestos'], ['suponiendo'], ['sin', 'confirmar'], ['asume']],
        answer: () => {
          if (!supuestos) return LOADING;
          const abiertos = supuestos.items.filter((item) => item.estado === 'abierto' || item.estado === 'preguntado');
          if (abiertos.length === 0) return say('No quedan supuestos abiertos: todos están resueltos o descartados.', here);
          return say(
            `Quedan **${plural(abiertos.length, 'supuesto abierto', 'supuestos abiertos')}** (${supuestos.cuenta.preguntados} ya preguntados al mandante):\n\n${bullets(abiertos.map((item) => item.supuesto.titulo), 5)}`,
            here,
          );
        },
      },
      {
        id: 'por-modulo',
        label: '¿En qué módulo hay más hallazgos?',
        match: [['modulo'], ['donde', 'hallazgos'], ['por', 'modulo']],
        answer: () => {
          if (!revision) return LOADING;
          const todos: Hallazgo[] = [...revision.inconsistencias, ...revision.supuestos];
          if (todos.length === 0) return say('No hay hallazgos en ningún módulo.', here);
          const counts = new Map<string, number>();
          for (const item of todos) counts.set(MODULO_LABEL[item.origen.modulo], (counts.get(MODULO_LABEL[item.origen.modulo]) ?? 0) + 1);
          const orden = [...counts.entries()].sort((a, b) => b[1] - a[1]);
          return say(`Hallazgos por módulo:\n\n${bullets(orden.map(([modulo, count]) => `${modulo}: ${count}`))}`, here);
        },
      },
      {
        id: 'antes-del-cierre',
        label: '¿Qué resuelvo antes del cierre?',
        match: [['cierre'], ['antes', 'cierre'], ['resuelvo'], ['primero']],
        answer: () => {
          if (!revision || !supuestos) return LOADING;
          const altas = revision.inconsistencias.filter((item) => item.gravedad === 'alta');
          const abiertos = supuestos.items.filter((item) => item.estado === 'abierto');
          if (altas.length === 0 && abiertos.length === 0) return say('No hay inconsistencias graves ni supuestos sin preguntar. La propuesta está en condiciones de cerrar.', here);
          const lista = [...altas.map((item) => `Corregir: ${item.titulo}`), ...abiertos.map((item) => `Preguntar o confirmar: ${item.supuesto.titulo}`)];
          return say(`Antes del cierre resolvería esto, en este orden:\n\n${bullets(lista, 6)}`, here, link('Ir a Pendientes', paths.pendientes(projectId)));
        },
      },
    ],
  };
}
