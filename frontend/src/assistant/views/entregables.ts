import { paths } from '../../app/paths';
import { estaCerrado, estaVencido, resumenCorto, responsableVigente, textoPlazo, agruparPorSobre } from '../../entregables/model';
import { useEntregables } from '../../entregables/store';
import { SOBRE_LABEL, type Entregable } from '../../entregables/types';
import { todayDay, type Day } from '../../gestion/dates';
import { useGestion } from '../../gestion/store';
import type { Persona } from '../../gestion/types';
import type { ViewAgentContext } from '../viewAgent/types';
import { bullets, link, plural, say } from './shared';

export type EntregablesData = { projectId: string; items: readonly Entregable[]; equipo: readonly Persona[]; today: Day };

export function buildEntregablesView({ projectId, items, equipo, today }: EntregablesData): ViewAgentContext {
  const here = link('Ir a Entregables', paths.entregables(projectId));
  const nameOf = (item: Entregable) => equipo.find((persona) => persona.id === responsableVigente(item, equipo))?.nombre ?? 'sin responsable';
  const none = say('Todavía no hay entregables cargados. Se cargan desde las bases en esta vista.', here);
  return {
    id: 'entregables',
    name: 'Entregables',
    projectId,
    questions: [
      {
        id: 'falta-por-sobre',
        label: '¿Qué falta por sobre?',
        match: [['falta', 'sobre'], ['por', 'sobre'], ['sobres'], ['administrativo'], ['tecnico'], ['economico']],
        answer: () => {
          if (items.length === 0) return none;
          const lines = agruparPorSobre(items).map((grupo) => {
            const open = grupo.items.filter((item) => !estaCerrado(item));
            return open.length === 0
              ? `${SOBRE_LABEL[grupo.sobre]}: completo (${grupo.items.length} de ${grupo.items.length})`
              : `${SOBRE_LABEL[grupo.sobre]}: faltan ${open.length} de ${grupo.items.length}: ${open.map((item) => item.nombre).join(', ')}`;
          });
          return say(`${resumenCorto(items, today)}.\n\n${bullets(lines)}`, here);
        },
      },
      {
        id: 'vencidos',
        label: '¿Qué entregables están vencidos?',
        match: [['entregables', 'vencidos'], ['vencidos'], ['atrasados'], ['fuera', 'plazo']],
        answer: () => {
          if (items.length === 0) return none;
          const late = items.filter((item) => estaVencido(item, today));
          if (late.length === 0) return say('No hay entregables vencidos.');
          return say(`**${plural(late.length, 'entregable vencido', 'entregables vencidos')}**:\n\n${bullets(late.map((item) => `${item.nombre} (${SOBRE_LABEL[item.sobre]}), ${nameOf(item)}: ${textoPlazo(item, today).text.toLowerCase()}`))}`, here);
        },
      },
      {
        id: 'sin-responsable',
        label: '¿Qué entregables no tienen responsable?',
        match: [['sin', 'responsable'], ['no', 'responsable'], ['nadie'], ['quien', 'prepara']],
        answer: () => {
          if (items.length === 0) return none;
          const orphan = items.filter((item) => responsableVigente(item, equipo) === null && !estaCerrado(item));
          if (orphan.length === 0) return say('Todos los entregables pendientes tienen responsable.');
          return say(`**${plural(orphan.length, 'entregable sin responsable', 'entregables sin responsable')}**:\n\n${bullets(orphan.map((item) => `${item.nombre} (${SOBRE_LABEL[item.sobre]})`))}`, here);
        },
      },
      {
        id: 'listos',
        label: '¿Cuántos entregables están listos?',
        match: [['cuantos', 'listos'], ['entregables', 'listos'], ['avance'], ['como', 'vamos']],
        answer: () => (items.length === 0 ? none : say(`${resumenCorto(items, today)}.`, here)),
      },
    ],
  };
}

export function useEntregablesView(projectId: string): ViewAgentContext {
  const { state } = useEntregables(projectId);
  const { state: gestion } = useGestion(projectId);
  return buildEntregablesView({ projectId, items: state.items, equipo: gestion.equipo, today: todayDay() });
}
