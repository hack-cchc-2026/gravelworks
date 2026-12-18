import { describe, expect, it } from 'vitest';
import { assistantSuggestions } from './suggestions';

describe('assistantSuggestions', () => {
  it('asks about the active condition on a sheet with scale', () => {
    const suggestions = assistantSuggestions({ scaled: true, condition: { name: 'Muro perimetral', kind: 'linear' } });
    expect(suggestions).toEqual([
      '¿Cuánto mide en total «Muro perimetral»?',
      'Mide «Muro perimetral» en esta hoja',
      'Revisa lo medido de «Muro perimetral» en esta hoja',
    ]);
  });

  it('counts a count condition and measures the area of an area condition', () => {
    expect(assistantSuggestions({ scaled: true, condition: { name: 'Luminarias', kind: 'count' } }).slice(0, 2)).toEqual([
      '¿Cuántas unidades de «Luminarias» hay en total?',
      'Cuenta «Luminarias» en esta hoja',
    ]);
    expect(assistantSuggestions({ scaled: true, condition: { name: 'Losa', kind: 'area' } })[1]).toBe('Mide el área de «Losa» en esta hoja');
  });

  it('asks for the scale first on a sheet without scale', () => {
    const withCondition = assistantSuggestions({ scaled: false, condition: { name: 'Muro perimetral', kind: 'linear' } });
    expect(withCondition[0]).toBe('¿Cómo fijo la escala de esta hoja?');
    expect(withCondition[2]).toBe('¿Cuánto mide en total «Muro perimetral»?');

    const without = assistantSuggestions({ scaled: false, condition: null });
    expect(without[0]).toBe('¿Cómo fijo la escala de esta hoja?');
    expect(without).toHaveLength(3);
  });

  it('suggests something about the whole sheet without an active condition', () => {
    expect(assistantSuggestions({ scaled: true, condition: null })).toEqual([
      'Resume lo medido en esta hoja',
      '¿Qué partidas faltan por medir en esta hoja?',
      'Crea las partidas que ves en esta hoja',
    ]);
  });

  it('always gives three different prompts', () => {
    for (const scaled of [true, false]) {
      for (const condition of [null, { name: 'X', kind: 'linear' as const }, { name: 'X', kind: 'count' as const }]) {
        const suggestions = assistantSuggestions({ scaled, condition });
        expect(new Set(suggestions).size).toBe(3);
      }
    }
  });
});
