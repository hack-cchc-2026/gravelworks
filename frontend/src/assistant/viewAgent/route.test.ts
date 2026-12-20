// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { fold, matchQuestion, routeText } from './route';
import type { AgentQuestion } from './types';

const question = (id: string, label: string, match: string[][]): AgentQuestion => ({ id, label, match, answer: () => ({ text: id }) });

const QUESTIONS = [
  question('sin-precio', '¿Qué partidas no tienen precio?', [['sin', 'precio'], ['no', 'tienen', 'precio']]),
  question('costo', '¿Cuál es el costo directo y cuánto es parcial?', [['costo', 'directo'], ['parcial']]),
  question('pesa', '¿Qué partida pesa más en el total?', [['pesa', 'mas'], ['total']]),
];
const VIEW = { questions: QUESTIONS };

describe('fold', () => {
  it('drops accents, capitals and signs', () => {
    expect(fold('¿Qué PARTIDAS no tienen precio?')).toBe('que partidas no tienen precio');
  });
});

describe('matchQuestion', () => {
  it('matches the suggested label exactly, ignoring accents and capitals', () => {
    expect(matchQuestion('que partidas NO tienen precio', QUESTIONS)?.id).toBe('sin-precio');
  });

  it('matches by key words, and the phrase with more stems wins', () => {
    expect(matchQuestion('dime cuál es el costo directo', QUESTIONS)?.id).toBe('costo');
    expect(matchQuestion('qué partida pesa más', QUESTIONS)?.id).toBe('pesa');
    // «total» alone is the weaker phrase of «pesa»; «pesa más» is the stronger one
    expect(matchQuestion('total', QUESTIONS)?.id).toBe('pesa');
  });

  it('matches word beginnings, so plurals and genders fit', () => {
    expect(matchQuestion('hay partidas sin precios', QUESTIONS)?.id).toBe('sin-precio');
  });

  it('does not match what the view does not ask, and never matches an empty text', () => {
    expect(matchQuestion('cuéntame un chiste', QUESTIONS)).toBeNull();
    expect(matchQuestion('   ', QUESTIONS)).toBeNull();
  });
});

describe('routeText', () => {
  it('answers locally when the text asks a question of the view, with or without a backend', () => {
    expect(routeText('¿Qué partidas no tienen precio?', VIEW, true)).toMatchObject({ kind: 'local' });
    expect(routeText('¿Qué partidas no tienen precio?', VIEW, false)).toMatchObject({ kind: 'local' });
  });

  it('sends to the backend what does not match, when the assistant with a model is available', () => {
    expect(routeText('Mide los muros de esta planta', VIEW, true)).toEqual({ kind: 'backend' });
  });

  it('says it is unavailable, and never invents an answer, when it does not match and there is no backend', () => {
    expect(routeText('Mide los muros de esta planta', VIEW, false)).toEqual({ kind: 'unavailable' });
    expect(routeText('Mide los muros de esta planta', null, false)).toEqual({ kind: 'unavailable' });
  });

  it('goes to the backend with no view registered when there is a backend', () => {
    expect(routeText('hola', null, true)).toEqual({ kind: 'backend' });
  });
});
