import { paths } from '../../app/paths';
import { evaluar, type Estado, type Resultado } from '../../norma/evaluate';
import { DESTINO_LABEL, type Destino } from '../../norma/rules';
import { useNorma } from '../../norma/useNorma';
import type { ViewAgentContext } from '../viewAgent/types';
import { bullets, link, LOADING, plural, say } from './shared';

export type NormaViewData = {
  projectId: string;
  /** `null` until the sheet and its partidas are loaded. */
  resultados: readonly Resultado[] | null;
  destino: Destino | null;
};

const SIN_DESTINO = 'Primero elige el tipo de edificación en Norma: sin eso no sé qué reglas te alcanzan.';

export function buildNormaView({ projectId, resultados, destino }: NormaViewData): ViewAgentContext {
  const here = link('Ir a Norma', paths.norma(projectId));
  const de = (estado: Estado) => (resultados ?? []).filter((r) => r.estado === estado);
  const titulo = (r: Resultado) => `${r.regla.limite}: ${r.detalle}`;
  return {
    id: 'norma',
    name: 'Norma',
    projectId,
    questions: [
      {
        id: 'cuantas-cumplen',
        label: '¿Cuántas reglas cumple el plano?',
        match: [['cuantas', 'reglas'], ['cumple', 'plano'], ['cumplen'], ['resumen']],
        answer: () => {
          if (resultados === null) return LOADING;
          if (destino === null) return say(SIN_DESTINO, here);
          const cumplen = de('cumple').length;
          const noCumplen = de('no_cumple').length;
          const abiertas = de('no_verificable').length;
          return say(
            `Para «${DESTINO_LABEL[destino]}»: **${cumplen} cumplen**, **${noCumplen} no cumplen** y **${abiertas} no se pueden verificar** con este plano. Lo que no se puede verificar no se cuenta como cumplido.`,
            here,
          );
        },
      },
      {
        id: 'no-cumplen',
        label: '¿Cuáles no cumplen y cómo se arreglan?',
        match: [['no', 'cumplen'], ['no', 'cumple'], ['arreglar'], ['arreglan'], ['fallan']],
        answer: () => {
          if (resultados === null) return LOADING;
          if (destino === null) return say(SIN_DESTINO, here);
          const fallan = de('no_cumple');
          if (fallan.length === 0) return say('Ninguna regla falla con lo que dice el plano hoy.', here);
          return say(
            `**${plural(fallan.length, 'regla no cumple', 'reglas no cumplen')}**:\n\n${bullets(fallan.map((r) => `${titulo(r)}${r.resolver ? ` ${r.resolver}` : ''}`))}`,
            here,
          );
        },
      },
      {
        id: 'no-verificables',
        label: '¿Qué falta para poder verificar el resto?',
        match: [['no', 'verificable'], ['no', 'verificables'], ['falta'], ['verificar']],
        answer: () => {
          if (resultados === null) return LOADING;
          if (destino === null) return say(SIN_DESTINO, here);
          const abiertas = de('no_verificable');
          if (abiertas.length === 0) return say('Todas las reglas que te alcanzan se pudieron verificar.', here);
          return say(`**${plural(abiertas.length, 'regla sin verificar', 'reglas sin verificar')}**:\n\n${bullets(abiertas.map(titulo))}`, here);
        },
      },
    ],
  };
}

export function useNormaView(projectId: string): ViewAgentContext {
  const { conditions, measurements, destino, isLoading, error } = useNorma(projectId);
  const resultados = isLoading || error !== null ? null : evaluar({ destino, conditions, measurements }).resultados;
  return buildNormaView({ projectId, resultados, destino });
}
