import type { AgentAction, AgentAnswer } from '../viewAgent/types';

export { plural } from '../../lib/format';

/** A list as Markdown bullets, `max` of them and then «y N más». */
export function bullets(items: readonly string[], max = 6): string {
  const shown = items.slice(0, max).map((item) => `- ${item}`);
  if (items.length > max) shown.push(`- y ${items.length - max} más`);
  return shown.join('\n');
}

export const link = (label: string, to: string): AgentAction => ({ kind: 'link', label, to });

export const say = (text: string, ...actions: AgentAction[]): AgentAnswer => (actions.length > 0 ? { text, actions } : { text });

/** «Sin datos» for a view that has not loaded what it needs: the agent never answers from what it has not seen. */
export const LOADING: AgentAnswer = { text: 'Todavía estoy cargando los datos de esta vista. Inténtalo en un momento.' };
