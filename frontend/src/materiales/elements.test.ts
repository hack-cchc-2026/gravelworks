// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { elementFromName, elementOf, fold, isElement } from './elements';

describe('elementFromName', () => {
  it('reads the element from the words of the name', () => {
    expect(elementFromName('Muro de hormigón e=20 cm')).toBe('muros');
    expect(elementFromName('Losa e=15 cm')).toBe('losas');
    expect(elementFromName('Pilar 30×30')).toBe('pilares');
    expect(elementFromName('COLUMNA C1')).toBe('pilares');
    expect(elementFromName('Viga V-101')).toBe('vigas');
    expect(elementFromName('Cadena de amarre')).toBe('vigas');
    expect(elementFromName('Radier e=10 cm')).toBe('fundaciones');
    expect(elementFromName('Zapata aislada Z1')).toBe('fundaciones');
    expect(elementFromName('Fundación corrida')).toBe('fundaciones');
  });

  it('puts what it cannot tell in «otros», and does not match inside other words', () => {
    expect(elementFromName('Tabique e=10 cm')).toBe('otros');
    expect(elementFromName('Puertas')).toBe('otros');
    expect(elementFromName('Muralla')).toBe('otros');
    expect(elementFromName('')).toBe('otros');
  });
});

describe('elementOf', () => {
  it('prefers the element the person chose', () => {
    expect(elementOf('c1', 'Radier', { c1: 'losas' })).toBe('losas');
    expect(elementOf('c2', 'Radier', { c1: 'losas' })).toBe('fundaciones');
  });
});

describe('fold and isElement', () => {
  it('folds case, accents and spaces', () => {
    expect(fold('  Hormigón   G25 ')).toBe('hormigon g25');
  });

  it('knows the six elements', () => {
    expect(isElement('vigas')).toBe(true);
    expect(isElement('techos')).toBe(false);
  });
});
