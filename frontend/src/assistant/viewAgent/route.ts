import type { AgentQuestion, ViewAgentContext } from './types';

/** Lowercase, no accents, no signs: «¿Qué partidas NO tienen precio?» is «que partidas no tienen precio». */
export function fold(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** How well a text fits a question: 0 when it does not. A written label is a perfect fit. */
function score(words: readonly string[], folded: string, question: AgentQuestion): number {
  if (fold(question.label) === folded) return Number.MAX_SAFE_INTEGER;
  let best = 0;
  for (const phrase of question.match) {
    if (phrase.length === 0) continue;
    const fits = phrase.every((stem) => words.some((word) => word.startsWith(fold(stem))));
    if (fits) best = Math.max(best, phrase.length);
  }
  return best;
}

/** The question of the view that the text asks, or `null`. No model: stems of words only. */
export function matchQuestion(text: string, questions: readonly AgentQuestion[]): AgentQuestion | null {
  const folded = fold(text);
  if (folded === '') return null;
  const words = folded.split(' ');
  let chosen: AgentQuestion | null = null;
  let chosenScore = 0;
  for (const question of questions) {
    const value = score(words, folded, question);
    if (value > chosenScore) {
      chosen = question;
      chosenScore = value;
    }
  }
  return chosen;
}

/**
 * Where a free text goes:
 * - `local`: it asks one of the questions of the view, so it is answered from the data of the project;
 * - `backend`: it does not, and the assistant with a model is available, so it goes there as it always did;
 * - `unavailable`: it does not and there is no assistant with a model: the panel says so and offers the questions.
 */
export type Route = { kind: 'local'; question: AgentQuestion } | { kind: 'backend' } | { kind: 'unavailable' };

export function routeText(text: string, view: Pick<ViewAgentContext, 'questions'> | null, backendAvailable: boolean): Route {
  const question = view ? matchQuestion(text, view.questions) : null;
  if (question) return { kind: 'local', question };
  return backendAvailable ? { kind: 'backend' } : { kind: 'unavailable' };
}
