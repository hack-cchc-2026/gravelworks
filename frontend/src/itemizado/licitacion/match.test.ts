// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { proposeLink, sameUnit, textSimilarity, tokens, type Candidate } from './match';

const candidate = (key: string, name: string, quantity: string, unit: string): Candidate => ({
  key,
  label: `${name} · ${quantity} · ${unit}`,
  text: `${name} ${quantity}`,
  unit,
});

const CANDIDATES = [
  candidate('muro-lm', 'Muro de hormigón e=20 cm', 'Largo', 'm'),
  candidate('muro-sm', 'Muro de hormigón e=20 cm', 'Superficie (una cara)', 'm²'),
  candidate('muro-m3', 'Muro de hormigón e=20 cm', 'Volumen', 'm³'),
  candidate('tabique-sm', 'Tabique e=10 cm', 'Superficie (ambas caras)', 'm²'),
  candidate('pilar-un', 'Pilar 30×30', 'Cantidad', 'un'),
  candidate('radier-sm', 'Radier e=10 cm', 'Área (sin descontar huecos)', 'm²'),
  candidate('artefactos', 'Artefactos sanitarios', 'Cantidad', 'un'),
];

const row = (description: string, unit: string, title = false) => ({ description, unit, title });

describe('tokens', () => {
  it('ignores accents, case, plurals and filler words', () => {
    expect(tokens('Pilares de HORMIGÓN')).toEqual(['pilar', 'hormigon']);
    expect(tokens('Tabiques')).toEqual(tokens('tabique'));
  });
});

describe('textSimilarity', () => {
  it('is 0 when only numbers agree', () => {
    expect(textSimilarity('Radier e=10 cm', 'Tabique e=10 cm')).toBe(0);
  });

  it('is higher the more words they share', () => {
    expect(textSimilarity('Muro de hormigón', 'Muro de hormigón armado')).toBeGreaterThan(textSimilarity('Muro', 'Muro de hormigón armado'));
  });
});

describe('sameUnit', () => {
  it('compares units however they are written', () => {
    expect(sameUnit('M2', 'm²')).toBe(true);
    expect(sameUnit('ml', 'm')).toBe(true);
    expect(sameUnit('m3', 'm²')).toBe(false);
  });
});

describe('proposeLink', () => {
  it('proposes the quantity whose name and unit agree', () => {
    expect(proposeLink(row('Hormigón H25 en muros e=20 cm', 'm3'), CANDIDATES)).toBe('muro-m3');
    expect(proposeLink(row('Moldaje de muros de hormigón, una cara', 'm2'), CANDIDATES)).toBe('muro-sm');
    expect(proposeLink(row('Radier e=10 cm', 'm2'), CANDIDATES)).toBe('radier-sm');
    expect(proposeLink(row('Pilares de hormigón 30x30 cm', 'un'), CANDIDATES)).toBe('pilar-un');
    expect(proposeLink(row('Tabiques de yeso cartón e=10 cm', 'm2'), CANDIDATES)).toBe('tabique-sm');
    expect(proposeLink(row('Artefactos sanitarios (WC, lavamanos)', 'un'), CANDIDATES)).toBe('artefactos');
  });

  it('prefers the unit when the name is the same', () => {
    expect(proposeLink(row('Muro de hormigón e=20 cm', 'ml'), CANDIDATES)).toBe('muro-lm');
  });

  it('offers nothing when no name is close', () => {
    expect(proposeLink(row('Enfierradura A630-420H', 'kg'), CANDIDATES)).toBeNull();
    expect(proposeLink(row('Pintura látex en muros interiores', 'm2'), CANDIDATES)).toBeNull();
  });

  it('never proposes for a chapter title', () => {
    expect(proposeLink(row('OBRA GRUESA: muro de hormigón', '', true), CANDIDATES)).toBeNull();
  });
});
